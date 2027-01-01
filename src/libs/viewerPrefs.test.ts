import { describe, expect, it } from "vitest";
import { createMemoryStorage } from "./store.ts";
import { DEFAULT_VIEWER_PREFS, createViewerPrefsStore } from "./viewerPrefs.ts";

describe("viewerPrefsStore", () => {
  it("returns calm defaults and persists updates", () => {
    const storage = createMemoryStorage();
    const store = createViewerPrefsStore(storage);

    expect(store.get()).toEqual(DEFAULT_VIEWER_PREFS);

    store.set({
      cameraMode: "orbit",
      lightingMode: "unlit",
      scrambleLength: 12,
      showCustomScrambleButton: true,
      soundEnabled: true,
      showActionBar: false,
      showHintButton: false,
      showSolveButton: false,
      showSolvedBanner: false,
      showReplayBar: true,
      keyboardShortcuts: false,
      pictureMode: true,
      showControlTips: false,
    });

    const reloaded = createViewerPrefsStore(storage);
    expect(reloaded.get()).toEqual({
      cameraMode: "orbit",
      lightingMode: "unlit",
      scrambleLength: 12,
      showCustomScrambleButton: true,
      soundEnabled: true,
      showActionBar: false,
      showHintButton: false,
      showSolveButton: false,
      showSolvedBanner: false,
      showReplayBar: true,
      keyboardShortcuts: false,
      pictureMode: true,
      showControlTips: false,
    });
  });

  it("validates each field independently and falls back on corrupt values", () => {
    const storage = createMemoryStorage();
    storage.setItem(
      "rwbycube:viewer-prefs:v1",
      JSON.stringify({
        cameraMode: "invalid-mode",
        lightingMode: "glossy",
        scrambleLength: 99,
        showCustomScrambleButton: "yes",
        showFaceLabels: "yes",
        showReplayBar: true,
        keyboardShortcuts: "nope",
      }),
    );

    const store = createViewerPrefsStore(storage);
    expect(store.get()).toEqual({
      cameraMode: "free-tumble",
      lightingMode: "glossy",
      scrambleLength: 20,
      showCustomScrambleButton: false,
      soundEnabled: false,
      showActionBar: true,
      showHintButton: true,
      showSolveButton: true,
      showSolvedBanner: true,
      showReplayBar: true,
      keyboardShortcuts: true,
      pictureMode: false,
      showControlTips: true,
    });
  });
});
