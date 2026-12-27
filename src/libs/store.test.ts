import { describe, expect, it, vi } from "vitest";
import { createJsonStore, createMemoryStorage } from "./store.ts";

describe("createJsonStore", () => {
  it("uses fallback when storage is empty and persists updates", () => {
    const storage = createMemoryStorage();
    const store = createJsonStore({
      key: "test:prefs",
      storage,
      fallback: () => ({ sound: false, count: 0 }),
    });

    expect(store.get()).toEqual({ sound: false, count: 0 });

    store.set({ sound: true, count: 3 });
    expect(store.get()).toEqual({ sound: true, count: 3 });

    const reloaded = createJsonStore({
      key: "test:prefs",
      storage,
      fallback: () => ({ sound: false, count: 0 }),
    });
    expect(reloaded.get()).toEqual({ sound: true, count: 3 });
  });

  it("falls back without clobbering raw storage on corrupt JSON or failed parse", () => {
    const storage = createMemoryStorage();
    storage.setItem("test:corrupt", "{bad-json");

    const corruptStore = createJsonStore({
      key: "test:corrupt",
      storage,
      fallback: () => ({ ok: true }),
    });
    expect(corruptStore.get()).toEqual({ ok: true });
    expect(storage.getItem("test:corrupt")).toBe("{bad-json");

    storage.setItem("test:rejected", JSON.stringify({ version: 99 }));
    const rejectedStore = createJsonStore({
      key: "test:rejected",
      storage,
      fallback: () => ({ version: 1 }),
      parse: (raw) =>
        raw && typeof raw === "object" && (raw as { version?: number }).version === 1
          ? (raw as { version: number })
          : null,
    });
    expect(rejectedStore.get()).toEqual({ version: 1 });
  });

  it("notifies subscribers on set and reset and supports unsubscribe", () => {
    const storage = createMemoryStorage();
    const store = createJsonStore({
      key: "test:sub",
      storage,
      fallback: () => ({ value: "init" }),
    });

    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.set({ value: "next" });
    store.reset();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get()).toEqual({ value: "init" });
    expect(storage.getItem("test:sub")).toBeNull();

    unsubscribe();
    store.set({ value: "after" });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
