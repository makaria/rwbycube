const DEFAULT_UPDATE_THROTTLE_MS = 60 * 60 * 1000;
const DEFAULT_APPLY_FALLBACK_MS = 4000;

export interface PWAUpdateState {
  updateAvailable: boolean;
  updating: boolean;
}

export interface PWAServiceWorkerLike {
  state: ServiceWorkerState;
  postMessage: (message: unknown) => void;
  addEventListener: (type: "statechange", listener: () => void) => void;
  removeEventListener: (type: "statechange", listener: () => void) => void;
}

export interface PWARegistrationLike {
  installing?: PWAServiceWorkerLike | null;
  waiting?: PWAServiceWorkerLike | null;
  update: () => Promise<unknown>;
  addEventListener?: (type: "updatefound", listener: () => void) => void;
  removeEventListener?: (type: "updatefound", listener: () => void) => void;
}

export interface PWAServiceWorkerContainerLike {
  controller?: PWAServiceWorkerLike | null;
  register: (
    scriptURL: string,
    options?: { scope?: string; updateViaCache?: ServiceWorkerUpdateViaCache },
  ) => Promise<PWARegistrationLike>;
  addEventListener?: (type: "controllerchange", listener: () => void) => void;
  removeEventListener?: (type: "controllerchange", listener: () => void) => void;
}

export interface PWAStorageLike {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export interface RegisterPWADeps {
  serviceWorker?: PWAServiceWorkerContainerLike | null;
  storage?: PWAStorageLike | null;
  protocol?: string;
  isOnline?: () => boolean;
  onVisibilityChange?: (listener: (visible: boolean) => void) => () => void;
  onOnlineChange?: (listener: (online: boolean) => void) => () => void;
  reload?: () => void;
  setTimeoutFn?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  now?: () => number;
  updateThrottleMs?: number;
  applyFallbackMs?: number;
}

const INITIAL_UPDATE_STATE: PWAUpdateState = {
  updateAvailable: false,
  updating: false,
};

function normalizeBasePath(raw = "/"): string {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

function defaultVisibilityListener(listener: (visible: boolean) => void): () => void {
  if (typeof document === "undefined") return () => {};
  const onChange = () => listener(document.visibilityState === "visible");
  document.addEventListener("visibilitychange", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
  };
}

function defaultOnlineListener(listener: (online: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onOnline = () => listener(true);
  const onOffline = () => listener(false);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}

async function ensurePersistentStorage(storage: PWAStorageLike | null): Promise<void> {
  if (!storage) return;
  try {
    if (typeof storage.persisted === "function" && (await storage.persisted())) {
      return;
    }
    if (typeof storage.persist === "function") {
      await storage.persist();
    }
  } catch {
    // Ignore storage persistence rejections in restricted browsers.
  }
}

export function createPWAController() {
  let state: PWAUpdateState = INITIAL_UPDATE_STATE;
  const listeners = new Set<() => void>();

  let activeRegistration: PWARegistrationLike | null = null;
  let userRequestedUpdate = false;
  let didReload = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let activeCleanup: (() => void) | null = null;
  let activeReload: () => void = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };
  let activeSetTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout> = (
    callback,
    ms,
  ) => setTimeout(callback, ms);
  let activeClearTimeout: (id: ReturnType<typeof setTimeout>) => void = (id) => clearTimeout(id);
  let activeApplyFallbackMs = DEFAULT_APPLY_FALLBACK_MS;

  function emit(): void {
    for (const listener of listeners) listener();
  }

  function setState(patch: Partial<PWAUpdateState>): void {
    const next: PWAUpdateState = { ...state, ...patch };
    if (next.updateAvailable === state.updateAvailable && next.updating === state.updating) {
      return;
    }
    state = next;
    emit();
  }

  function clearFallbackTimer(): void {
    if (fallbackTimer !== null) {
      activeClearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function reloadOnce(): void {
    if (didReload) return;
    didReload = true;
    clearFallbackTimer();
    activeReload();
  }

  function resetLifecycle(): void {
    activeCleanup?.();
    activeCleanup = null;
    clearFallbackTimer();
    activeRegistration = null;
    userRequestedUpdate = false;
    didReload = false;
    setState(INITIAL_UPDATE_STATE);
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getSnapshot(): PWAUpdateState {
    return state;
  }

  function applyUpdate(): void {
    const waiting = activeRegistration?.waiting;
    if (!waiting) return;
    userRequestedUpdate = true;
    setState({ updateAvailable: true, updating: true });
    waiting.postMessage({ type: "SKIP_WAITING" });

    if (fallbackTimer === null) {
      fallbackTimer = activeSetTimeout(() => {
        fallbackTimer = null;
        if (userRequestedUpdate) {
          reloadOnce();
        }
      }, activeApplyFallbackMs);
    }
  }

  function dismissUpdate(): void {
    if (state.updating) return;
    setState({ updateAvailable: false });
  }

  /**
   * Registers the revisioned precache Service Worker, tracks waiting updates for
   * explicit user-triggered activation, schedules throttled background update checks
   * on tab return and reconnect, and requests persistent storage for IndexedDB data.
   */
  async function register(baseUrl = "/", deps: RegisterPWADeps = {}): Promise<() => void> {
    resetLifecycle();

    const protocol =
      deps.protocol ?? (typeof window !== "undefined" ? window.location.protocol : "https:");
    const serviceWorker =
      deps.serviceWorker !== undefined
        ? deps.serviceWorker
        : typeof navigator !== "undefined" && "serviceWorker" in navigator
          ? navigator.serviceWorker
          : null;

    if (!serviceWorker || protocol === "file:") {
      return () => {};
    }

    const storage =
      deps.storage !== undefined
        ? deps.storage
        : typeof navigator !== "undefined" && "storage" in navigator
          ? navigator.storage
          : null;
    const isOnline =
      deps.isOnline ?? (() => (typeof navigator !== "undefined" ? navigator.onLine : true));
    const onVisibilityChange = deps.onVisibilityChange ?? defaultVisibilityListener;
    const onOnlineChange = deps.onOnlineChange ?? defaultOnlineListener;
    const now = deps.now ?? (() => Date.now());
    const updateThrottleMs = deps.updateThrottleMs ?? DEFAULT_UPDATE_THROTTLE_MS;

    activeReload =
      deps.reload ??
      (() => {
        if (typeof window !== "undefined") {
          window.location.reload();
        }
      });
    activeSetTimeout = deps.setTimeoutFn ?? ((cb, ms) => setTimeout(cb, ms));
    activeClearTimeout = deps.clearTimeoutFn ?? ((id) => clearTimeout(id));
    activeApplyFallbackMs = deps.applyFallbackMs ?? DEFAULT_APPLY_FALLBACK_MS;

    void ensurePersistentStorage(storage);

    let hadController = Boolean(serviceWorker.controller);
    const normalizedBase = normalizeBasePath(baseUrl);
    let registration: PWARegistrationLike;
    try {
      registration = await serviceWorker.register(`${normalizedBase}sw.js`, {
        scope: normalizedBase,
        updateViaCache: "none",
      });
    } catch {
      return () => {};
    }

    activeRegistration = registration;

    const workerCleanups = new Set<() => void>();
    const watchInstallingWorker = (worker: PWAServiceWorkerLike) => {
      const handleStateChange = () => {
        if (worker.state === "installed") {
          if (hadController || Boolean(serviceWorker.controller)) {
            setState({ updateAvailable: true });
          }
          cleanupWorker();
        } else if (worker.state === "activated" || worker.state === "redundant") {
          cleanupWorker();
        }
      };

      const cleanupWorker = () => {
        worker.removeEventListener("statechange", handleStateChange);
        workerCleanups.delete(cleanupWorker);
      };

      if (worker.state === "installed") {
        if (hadController || Boolean(serviceWorker.controller)) {
          setState({ updateAvailable: true });
        }
        return;
      }
      if (worker.state === "activated" || worker.state === "redundant") {
        return;
      }

      workerCleanups.add(cleanupWorker);
      worker.addEventListener("statechange", handleStateChange);
    };

    if (registration.waiting && (hadController || Boolean(serviceWorker.controller))) {
      setState({ updateAvailable: true });
    }
    if (registration.installing) {
      watchInstallingWorker(registration.installing);
    }

    const onUpdateFound = () => {
      if (registration.installing) {
        watchInstallingWorker(registration.installing);
      }
    };
    registration.addEventListener?.("updatefound", onUpdateFound);

    const onControllerChange = () => {
      hadController = true;
      if (userRequestedUpdate) {
        reloadOnce();
      } else {
        setState({ updateAvailable: false, updating: false });
      }
    };
    serviceWorker.addEventListener?.("controllerchange", onControllerChange);

    let lastUpdateCheckAt = now();
    const maybeCheckForUpdate = () => {
      if (!isOnline()) return;
      const timestamp = now();
      if (timestamp - lastUpdateCheckAt < updateThrottleMs) return;
      lastUpdateCheckAt = timestamp;
      void registration.update().catch(() => {});
    };

    const unsubVisibility = onVisibilityChange((visible) => {
      if (visible) maybeCheckForUpdate();
    });
    const unsubOnline = onOnlineChange((online) => {
      if (online) maybeCheckForUpdate();
    });

    const cleanup = () => {
      unsubVisibility();
      unsubOnline();
      registration.removeEventListener?.("updatefound", onUpdateFound);
      serviceWorker.removeEventListener?.("controllerchange", onControllerChange);
      for (const cleanupWorker of Array.from(workerCleanups)) {
        cleanupWorker();
      }
      clearFallbackTimer();
      if (activeRegistration === registration) {
        activeRegistration = null;
      }
      if (activeCleanup === cleanup) {
        activeCleanup = null;
      }
    };

    activeCleanup = cleanup;
    return cleanup;
  }

  return {
    register,
    subscribe,
    getSnapshot,
    applyUpdate,
    dismissUpdate,
  };
}

const defaultController = createPWAController();

export const registerPWA = defaultController.register;
export const subscribePWAUpdate = defaultController.subscribe;
export const getPWAUpdateSnapshot = defaultController.getSnapshot;
export const applyPWAUpdate = defaultController.applyUpdate;
export const dismissPWAUpdate = defaultController.dismissUpdate;
