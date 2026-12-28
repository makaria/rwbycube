export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * In-memory `StorageLike` adapter for tests and non-browser environments.
 */
export function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/**
 * Safely resolves `localStorage` when available and accessible.
 */
export function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage access (e.g. private mode or sandboxed iframe).
  }
  return null;
}

export interface JsonStore<T> {
  get(): T;
  set(value: T): void;
  reset(): void;
  subscribe(listener: () => void): () => void;
}

export interface JsonStoreOptions<T> {
  key: string;
  fallback: () => T;
  parse?: (raw: unknown) => T | null;
  storage?: StorageLike | null;
  onParseError?: (error: unknown) => void;
}

/**
 * Lightweight persisted JSON store with strict parse fallback and subscriber notifications.
 * Compatible with React's `useSyncExternalStore`.
 */
export function createJsonStore<T>(options: JsonStoreOptions<T>): JsonStore<T> {
  const storage = options.storage === undefined ? getBrowserStorage() : options.storage;
  const listeners = new Set<() => void>();

  const readInitial = (): T => {
    if (!storage) return options.fallback();
    try {
      const raw = storage.getItem(options.key);
      if (raw === null) return options.fallback();
      const parsed: unknown = JSON.parse(raw);
      if (options.parse) {
        const validated = options.parse(parsed);
        if (validated === null) {
          options.onParseError?.(new Error(`Validation failed for "${options.key}"`));
          return options.fallback();
        }
        return validated;
      }
      return parsed as T;
    } catch (error) {
      // Keep raw storage untouched on malformed JSON so it can be inspected or recovered.
      options.onParseError?.(error);
      return options.fallback();
    }
  };

  let current = readInitial();

  const notify = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    get: () => current,
    set: (value: T) => {
      current = value;
      if (storage) {
        try {
          storage.setItem(options.key, JSON.stringify(value));
        } catch {
          // Ignore quota or restricted-storage write errors; in-memory state stays valid.
        }
      }
      notify();
    },
    reset: () => {
      current = options.fallback();
      if (storage) {
        try {
          storage.removeItem(options.key);
        } catch {
          // Ignore restricted-storage errors.
        }
      }
      notify();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
