const DEFAULT_UPDATE_THROTTLE_MS = 60 * 60 * 1000;

export interface PWARegistrationLike {
  update: () => Promise<unknown>;
}

export interface PWAServiceWorkerContainerLike {
  register: (
    scriptURL: string,
    options?: { scope?: string; updateViaCache?: ServiceWorkerUpdateViaCache },
  ) => Promise<PWARegistrationLike>;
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
  now?: () => number;
  updateThrottleMs?: number;
}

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

/**
 * Registers the revisioned precache Service Worker, schedules throttled background
 * update checks on tab return, and requests persistent storage for IndexedDB data.
 */
export async function registerPWA(baseUrl = "/", deps: RegisterPWADeps = {}): Promise<() => void> {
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
  const now = deps.now ?? (() => Date.now());
  const updateThrottleMs = deps.updateThrottleMs ?? DEFAULT_UPDATE_THROTTLE_MS;

  void ensurePersistentStorage(storage);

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

  let lastUpdateCheckAt = now();
  return onVisibilityChange((visible) => {
    if (!visible || !isOnline()) return;
    const timestamp = now();
    if (timestamp - lastUpdateCheckAt < updateThrottleMs) return;
    lastUpdateCheckAt = timestamp;
    void registration.update().catch(() => {});
  });
}
