import { describe, expect, it } from "vitest";
import { createMemoryStorage } from "./store.ts";
import { DEFAULT_VIEWER_PREFS, createViewerPrefsStore } from "./viewerPrefs.ts";

describe("viewerPrefsStore", () => {
  it("returns calm defaults and persists updates", () => {
    const storage = createMemoryStorage();
    const store = createViewerPrefsStore(storage);

    expect(store.get()).toEqual(DEFAULT_VIEWER_PREFS);

    store.set({
      cameraMode: "free-tumble",
      lightingMode: "unlit",
      showFaceLabels: true,
      soundEnabled: true,
    });

    const reloaded = createViewerPrefsStore(storage);
    expect(reloaded.get()).toEqual({
      cameraMode: "free-tumble",
      lightingMode: "unlit",
      showFaceLabels: true,
      soundEnabled: true,
    });
  });

  it("validates each field independently and falls back on corrupt values", () => {
    const storage = createMemoryStorage();
    storage.setItem(
      "rwbycube:viewer-prefs:v1",
      JSON.stringify({
        cameraMode: "invalid-mode",
        lightingMode: "glossy",
        showFaceLabels: "yes",
      }),
    );

    const store = createViewerPrefsStore(storage);
    expect(store.get()).toEqual({
      cameraMode: "orbit",
      lightingMode: "glossy",
      showFaceLabels: false,
      soundEnabled: false,
    });
  });
});
