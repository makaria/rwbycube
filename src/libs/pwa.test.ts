import { describe, expect, it, vi } from "vitest";
import {
  createPWAController,
  registerPWA,
  type PWARegistrationLike,
  type PWAServiceWorkerContainerLike,
  type PWAServiceWorkerLike,
} from "./pwa.ts";

function createFakeWorker(initialState: ServiceWorkerState = "installing") {
  const listeners = new Set<() => void>();
  const messages: unknown[] = [];
  let state: ServiceWorkerState = initialState;

  const worker: PWAServiceWorkerLike = {
    get state() {
      return state;
    },
    postMessage(message: unknown) {
      messages.push(message);
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };

  return {
    worker,
    messages,
    listenerCount: () => listeners.size,
    setState(next: ServiceWorkerState) {
      state = next;
      for (const listener of Array.from(listeners)) listener();
    },
  };
}

function createFakeSWEnv(options?: { hasController?: boolean; update?: () => Promise<void> }) {
  const controllerListeners = new Set<() => void>();
  const updateListeners = new Set<() => void>();
  let controller: PWAServiceWorkerLike | null = options?.hasController
    ? createFakeWorker("activated").worker
    : null;

  const registration: PWARegistrationLike = {
    installing: null,
    waiting: null,
    update: options?.update ?? vi.fn(async () => {}),
    addEventListener(_type, listener) {
      updateListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      updateListeners.delete(listener);
    },
  };

  const serviceWorker: PWAServiceWorkerContainerLike = {
    get controller() {
      return controller;
    },
    register: vi.fn(async () => registration),
    addEventListener(_type, listener) {
      controllerListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      controllerListeners.delete(listener);
    },
  };

  return {
    serviceWorker,
    registration,
    controllerListenerCount: () => controllerListeners.size,
    updateListenerCount: () => updateListeners.size,
    emitUpdateFound(worker: PWAServiceWorkerLike) {
      registration.installing = worker;
      for (const listener of Array.from(updateListeners)) listener();
    },
    emitControllerChange(nextController: PWAServiceWorkerLike) {
      controller = nextController;
      registration.waiting = null;
      for (const listener of Array.from(controllerListeners)) listener();
    },
  };
}

describe("libs/pwa registerPWA & update lifecycle", () => {
  it("registers sw.js with normalized subpath scope and updateViaCache: none", async () => {
    const register = vi.fn(async () => ({ update: vi.fn(async () => {}) }));
    const cleanup = await registerPWA("/rwbycube", {
      serviceWorker: { register },
      storage: null,
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    expect(register).toHaveBeenCalledWith("/rwbycube/sw.js", {
      scope: "/rwbycube/",
      updateViaCache: "none",
    });
    cleanup();
  });

  it("no-ops when service worker is unavailable or on file: protocol", async () => {
    const register = vi.fn(async () => ({ update: vi.fn(async () => {}) }));

    const cleanupNoSw = await registerPWA("/", {
      serviceWorker: null,
      storage: null,
      protocol: "https:",
    });
    cleanupNoSw();

    const cleanupFile = await registerPWA("/", {
      serviceWorker: { register },
      storage: null,
      protocol: "file:",
    });
    cleanupFile();

    expect(register).not.toHaveBeenCalled();
  });

  it("does not mark updateAvailable or reload on first-time install", async () => {
    const env = createFakeSWEnv({ hasController: false });
    const installing = createFakeWorker("installing");
    env.registration.installing = installing.worker;
    const reload = vi.fn();
    const controller = createPWAController();

    const cleanup = await controller.register("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      reload,
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    installing.setState("installed");
    expect(controller.getSnapshot()).toEqual({ updateAvailable: false, updating: false });

    env.emitControllerChange(installing.worker);
    expect(reload).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toEqual({ updateAvailable: false, updating: false });
    cleanup();
  });

  it("detects an already waiting worker and transitions from updatefound -> installed", async () => {
    const envWithWaiting = createFakeSWEnv({ hasController: true });
    envWithWaiting.registration.waiting = createFakeWorker("installed").worker;
    const controllerA = createPWAController();
    const cleanupA = await controllerA.register("/", {
      serviceWorker: envWithWaiting.serviceWorker,
      storage: null,
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });
    expect(controllerA.getSnapshot()).toEqual({ updateAvailable: true, updating: false });
    cleanupA();

    const envWithUpdate = createFakeSWEnv({ hasController: true });
    const controllerB = createPWAController();
    const subscriber = vi.fn();
    controllerB.subscribe(subscriber);

    const cleanupB = await controllerB.register("/", {
      serviceWorker: envWithUpdate.serviceWorker,
      storage: null,
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    const nextWorker = createFakeWorker("installing");
    envWithUpdate.emitUpdateFound(nextWorker.worker);
    expect(controllerB.getSnapshot().updateAvailable).toBe(false);

    nextWorker.setState("installed");
    expect(controllerB.getSnapshot()).toEqual({ updateAvailable: true, updating: false });
    expect(subscriber).toHaveBeenCalledTimes(1);
    cleanupB();
  });

  it("posts SKIP_WAITING on applyUpdate and reloads once on controllerchange", async () => {
    const env = createFakeSWEnv({ hasController: true });
    const waiting = createFakeWorker("installed");
    env.registration.waiting = waiting.worker;
    const reload = vi.fn();
    const clearTimeoutFn = vi.fn();
    const controller = createPWAController();

    const cleanup = await controller.register("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      reload,
      setTimeoutFn: () => 123 as unknown as ReturnType<typeof setTimeout>,
      clearTimeoutFn,
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    controller.applyUpdate();
    expect(controller.getSnapshot()).toEqual({ updateAvailable: true, updating: true });
    expect(waiting.messages).toEqual([{ type: "SKIP_WAITING" }]);

    // Cannot dismiss while updating
    controller.dismissUpdate();
    expect(controller.getSnapshot().updateAvailable).toBe(true);

    env.emitControllerChange(waiting.worker);
    env.emitControllerChange(waiting.worker);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(clearTimeoutFn).toHaveBeenCalledWith(123);
    cleanup();
  });

  it("triggers fallback reload timer when controllerchange never fires after applyUpdate", async () => {
    const env = createFakeSWEnv({ hasController: true });
    const waiting = createFakeWorker("installed");
    env.registration.waiting = waiting.worker;
    const reload = vi.fn();
    let scheduledCallback: (() => void) | null = null;
    const controller = createPWAController();

    const cleanup = await controller.register("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      reload,
      applyFallbackMs: 2500,
      setTimeoutFn: (cb, ms) => {
        expect(ms).toBe(2500);
        scheduledCallback = cb;
        return 77 as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeoutFn: () => {},
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    controller.applyUpdate();
    expect(reload).not.toHaveBeenCalled();
    expect(scheduledCallback).not.toBeNull();
    scheduledCallback!();
    expect(reload).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("clears updateAvailable without reloading on secondary tabs when controllerchange fires", async () => {
    const env = createFakeSWEnv({ hasController: true });
    const waiting = createFakeWorker("installed");
    env.registration.waiting = waiting.worker;
    const reload = vi.fn();
    const controller = createPWAController();

    const cleanup = await controller.register("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      reload,
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    expect(controller.getSnapshot().updateAvailable).toBe(true);
    env.emitControllerChange(waiting.worker);
    expect(reload).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toEqual({ updateAvailable: false, updating: false });
    cleanup();
  });

  it("dismisses waiting update prompt when not updating", async () => {
    const env = createFakeSWEnv({ hasController: true });
    env.registration.waiting = createFakeWorker("installed").worker;
    const controller = createPWAController();

    const cleanup = await controller.register("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });

    expect(controller.getSnapshot().updateAvailable).toBe(true);
    controller.dismissUpdate();
    expect(controller.getSnapshot()).toEqual({ updateAvailable: false, updating: false });
    cleanup();
  });

  it("throttles background update checks on visibilitychange and online reconnect, and cleans up listeners", async () => {
    let clock = 10_000;
    let online = true;
    const visibilityListeners: Array<(visible: boolean) => void> = [];
    const onlineListeners: Array<(online: boolean) => void> = [];
    const emitVisibility = (visible: boolean) => {
      for (const listener of visibilityListeners) listener(visible);
    };
    const emitOnline = (nextOnline: boolean) => {
      online = nextOnline;
      for (const listener of onlineListeners) listener(nextOnline);
    };
    const update = vi.fn(async () => {});
    const unsubVis = vi.fn();
    const unsubOnline = vi.fn();
    const env = createFakeSWEnv({ hasController: true, update });
    const installing = createFakeWorker("installing");

    const cleanup = await registerPWA("/", {
      serviceWorker: env.serviceWorker,
      storage: null,
      protocol: "https:",
      isOnline: () => online,
      now: () => clock,
      updateThrottleMs: 60_000,
      onVisibilityChange: (listener) => {
        visibilityListeners.push(listener);
        return unsubVis;
      },
      onOnlineChange: (listener) => {
        onlineListeners.push(listener);
        return unsubOnline;
      },
    });

    env.emitUpdateFound(installing.worker);
    expect(installing.listenerCount()).toBe(1);
    expect(env.updateListenerCount()).toBe(1);
    expect(env.controllerListenerCount()).toBe(1);

    emitVisibility(false);
    emitVisibility(true);
    expect(update).not.toHaveBeenCalled();

    clock += 60_000;
    emitOnline(false);
    emitVisibility(true);
    expect(update).not.toHaveBeenCalled();

    emitOnline(true);
    expect(update).toHaveBeenCalledTimes(1);

    clock += 30_000;
    emitVisibility(true);
    expect(update).toHaveBeenCalledTimes(1);

    cleanup();
    expect(unsubVis).toHaveBeenCalledTimes(1);
    expect(unsubOnline).toHaveBeenCalledTimes(1);
    expect(env.updateListenerCount()).toBe(0);
    expect(env.controllerListenerCount()).toBe(0);
    expect(installing.listenerCount()).toBe(0);
  });

  it("requests persistent storage only when not already persisted", async () => {
    const persistFirst = vi.fn(async () => true);
    await registerPWA("/", {
      serviceWorker: { register: async () => ({ update: async () => {} }) },
      storage: {
        persisted: async () => false,
        persist: persistFirst,
      },
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });
    await Promise.resolve();
    expect(persistFirst).toHaveBeenCalledTimes(1);

    const persistSecond = vi.fn(async () => true);
    await registerPWA("/", {
      serviceWorker: { register: async () => ({ update: async () => {} }) },
      storage: {
        persisted: async () => true,
        persist: persistSecond,
      },
      protocol: "https:",
      onVisibilityChange: () => () => {},
      onOnlineChange: () => () => {},
    });
    await Promise.resolve();
    expect(persistSecond).not.toHaveBeenCalled();
  });
});
