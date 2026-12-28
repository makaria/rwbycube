import { describe, expect, it, vi } from "vitest";
import { registerPWA } from "./pwa.ts";

describe("libs/pwa registerPWA", () => {
  it("registers sw.js with normalized subpath scope and updateViaCache: none", async () => {
    const register = vi.fn(async () => ({ update: vi.fn(async () => {}) }));
    const cleanup = await registerPWA("/rwbycube", {
      serviceWorker: { register },
      storage: null,
      protocol: "https:",
      onVisibilityChange: () => () => {},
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

  it("throttles background update checks on visibilitychange and skips when offline", async () => {
    let clock = 10_000;
    let online = true;
    const visibilityListeners: Array<(visible: boolean) => void> = [];
    const emitVisibility = (visible: boolean) => {
      for (const listener of visibilityListeners) listener(visible);
    };
    const update = vi.fn(async () => {});
    const unsub = vi.fn();

    const cleanup = await registerPWA("/", {
      serviceWorker: { register: async () => ({ update }) },
      storage: null,
      protocol: "https:",
      isOnline: () => online,
      now: () => clock,
      updateThrottleMs: 60_000,
      onVisibilityChange: (listener) => {
        visibilityListeners.push(listener);
        return unsub;
      },
    });

    emitVisibility(false);
    emitVisibility(true);
    expect(update).not.toHaveBeenCalled();

    clock += 60_000;
    online = false;
    emitVisibility(true);
    expect(update).not.toHaveBeenCalled();

    online = true;
    emitVisibility(true);
    expect(update).toHaveBeenCalledTimes(1);

    clock += 30_000;
    emitVisibility(true);
    expect(update).toHaveBeenCalledTimes(1);

    cleanup();
    expect(unsub).toHaveBeenCalledTimes(1);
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
    });
    await Promise.resolve();
    expect(persistSecond).not.toHaveBeenCalled();
  });
});
