import { describe, expect, it, vi } from "vitest";
import swTemplate from "../../scripts/sw.template.js?raw";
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

function createFakeCacheStorage() {
  const stores = new Map<string, Map<string, Response>>();

  const toKey = (input: RequestInfo | URL): string =>
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

  const open = async (name: string) => {
    let store = stores.get(name);
    if (!store) {
      store = new Map<string, Response>();
      stores.set(name, store);
    }
    return {
      async match(request: RequestInfo | URL) {
        const found = store!.get(toKey(request));
        return found ? found.clone() : undefined;
      },
      async put(request: RequestInfo | URL, response: Response) {
        store!.set(toKey(request), response.clone());
      },
    };
  };

  return {
    stores,
    caches: {
      open,
      keys: async () => Array.from(stores.keys()),
      delete: async (name: string) => stores.delete(name),
    },
  };
}

function loadServiceWorkerTemplate(options: {
  revision: string;
  manifest: Array<{ url: string; revision: string; immutable: boolean }>;
  fetchImpl: (request: Request) => Promise<Response>;
  scope?: string;
}) {
  const source = swTemplate
    .replace('"__SW_REVISION__"', JSON.stringify(options.revision))
    .replace("/* __PRECACHE_MANIFEST__ */ []", JSON.stringify(options.manifest));

  const fakeCaches = createFakeCacheStorage();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const update = vi.fn(async () => {});
  const scope = options.scope ?? "https://example.test/rwbycube/";

  const selfObj = {
    registration: { scope, update },
    crypto: globalThis.crypto,
    clients: { claim: vi.fn(async () => {}) },
    skipWaiting: vi.fn(async () => {}),
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
  };

  const runWorker = new Function("self", "caches", "fetch", source);
  runWorker(selfObj, fakeCaches.caches, options.fetchImpl);

  async function dispatchInstall(): Promise<void> {
    const waits: Promise<unknown>[] = [];
    for (const handler of listeners.get("install") ?? []) {
      handler({ waitUntil: (promise: Promise<unknown>) => waits.push(promise) });
    }
    await Promise.all(waits);
  }

  async function dispatchFetch(request: Request): Promise<{
    response: Response | undefined;
    waitUntilPromises: Promise<unknown>[];
  }> {
    let responsePromise: Promise<Response> | undefined;
    const waitUntilPromises: Promise<unknown>[] = [];
    for (const handler of listeners.get("fetch") ?? []) {
      handler({
        request,
        respondWith: (p: Promise<Response>) => {
          responsePromise = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          waitUntilPromises.push(p);
        },
      });
    }
    const response = responsePromise ? await responsePromise : undefined;
    await Promise.all(waitUntilPromises);
    return { response, waitUntilPromises };
  }

  return { fakeCaches, update, scope, dispatchInstall, dispatchFetch };
}

async function sha256Prefix12(content: string): Promise<string> {
  const encoded = new TextEncoder().encode(content);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
}

describe("scripts/sw.template.js precache verification & fetch hardening", () => {
  it("fetches non-immutable entries with ?__sw_rev and cache: reload, verifies SHA-256, and caches under clean URL", async () => {
    const html = "<!doctype html><html><body>rwbycube fresh</body></html>";
    const revision = await sha256Prefix12(html);
    const seenRequests: Request[] = [];

    const sw = loadServiceWorkerTemplate({
      revision: "rev-test-1",
      manifest: [{ url: "./index.html", revision, immutable: false }],
      fetchImpl: async (request) => {
        seenRequests.push(request);
        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    });

    await sw.dispatchInstall();

    expect(seenRequests).toHaveLength(1);
    expect(seenRequests[0].url).toBe(
      `https://example.test/rwbycube/index.html?__sw_rev=${revision}`,
    );
    expect(seenRequests[0].cache).toBe("reload");

    const precache = sw.fakeCaches.stores.get("rwbycube-precache-rev-test-1");
    expect(precache).toBeDefined();
    expect(precache!.has("https://example.test/rwbycube/index.html")).toBe(true);
    expect(
      precache!.has(`https://example.test/rwbycube/index.html?__sw_rev=${revision}`),
    ).toBe(false);
    expect(await precache!.get("https://example.test/rwbycube/index.html")!.text()).toBe(html);
  });

  it("aborts install and does not cache stale HTML when SHA-256 mismatches entry.revision", async () => {
    const freshHtml = "<!doctype html><html><body>rwbycube fresh</body></html>";
    const staleHtml = "<!doctype html><html><body>rwbycube stale</body></html>";
    const revision = await sha256Prefix12(freshHtml);

    const sw = loadServiceWorkerTemplate({
      revision: "rev-test-2",
      manifest: [{ url: "./index.html", revision, immutable: false }],
      fetchImpl: async () =>
        new Response(staleHtml, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    });

    await expect(sw.dispatchInstall()).rejects.toThrow(/Precache revision mismatch/);

    const precache = sw.fakeCaches.stores.get("rwbycube-precache-rev-test-2");
    expect(precache?.has("https://example.test/rwbycube/index.html") ?? false).toBe(false);
  });

  it("triggers registration.update() on assets/* 404 without caching the 404 response", async () => {
    const sw = loadServiceWorkerTemplate({
      revision: "rev-test-3",
      manifest: [],
      fetchImpl: async () => new Response("Not Found", { status: 404 }),
    });

    const missingAssetUrl = "https://example.test/rwbycube/assets/missing-abc.js";
    const { response } = await sw.dispatchFetch(new Request(missingAssetUrl));

    expect(response?.status).toBe(404);
    expect(sw.update).toHaveBeenCalledTimes(1);
    const runtime = sw.fakeCaches.stores.get("rwbycube-runtime-rev-test-3");
    expect(runtime?.has(missingAssetUrl) ?? false).toBe(false);
  });
});
