import { describe, expect, it } from "vitest";
import { SPEEDCUBER_SHORTCUTS, assignShortcut } from "./shortcuts.ts";
import { createMemoryStorage } from "./store.ts";
import {
  DEFAULT_VIEWER_PREFS,
  createViewerPrefsStore,
  getDefaultViewerPrefs,
} from "./viewerPrefs.ts";

describe("viewerPrefsStore", () => {
  it("returns minimal desktop defaults and persists updates", () => {
    const storage = createMemoryStorage();
    const store = createViewerPrefsStore(storage, { isDesktop: true });

    expect(store.get()).toEqual({
      cameraMode: "free-tumble",
      lightingMode: "studio",
      scrambleLength: 20,
      showCustomScrambleButton: false,
      soundEnabled: false,
      showActionBar: true,
      showHintButton: false,
      showSolveButton: false,
      showSolvedBanner: true,
      showReplayBar: false,
      keyboardShortcuts: true,
      shortcuts: DEFAULT_VIEWER_PREFS.shortcuts,
      pictureMode: false,
      showControlTips: false,
    });

    const customShortcuts = assignShortcut(SPEEDCUBER_SHORTCUTS, "action.retry", null).next;
    const withHint = assignShortcut(customShortcuts, "action.hint", "H").next;

    store.set({
      cameraMode: "orbit",
      lightingMode: "unlit",
      scrambleLength: 12,
      showCustomScrambleButton: true,
      soundEnabled: true,
      showActionBar: false,
      showHintButton: true,
      showSolveButton: true,
      showSolvedBanner: false,
      showReplayBar: true,
      keyboardShortcuts: false,
      shortcuts: withHint,
      pictureMode: true,
      showControlTips: true,
    });

    const reloaded = createViewerPrefsStore(storage, { isDesktop: true });
    expect(reloaded.get()).toEqual({
      cameraMode: "orbit",
      lightingMode: "unlit",
      scrambleLength: 12,
      showCustomScrambleButton: true,
      soundEnabled: true,
      showActionBar: false,
      showHintButton: true,
      showSolveButton: true,
      showSolvedBanner: false,
      showReplayBar: true,
      keyboardShortcuts: false,
      shortcuts: withHint,
      pictureMode: true,
      showControlTips: true,
    });
  });

  it("defaults keyboardShortcuts to false on mobile while preserving saved opt-in", () => {
    const storage = createMemoryStorage();
    const mobileStore = createViewerPrefsStore(storage, { isDesktop: false });
    expect(mobileStore.get()).toEqual(getDefaultViewerPrefs(false));
    expect(mobileStore.get().keyboardShortcuts).toBe(false);

    storage.setItem(
      "rwbycube:viewer-prefs:v1",
      JSON.stringify({
        keyboardShortcuts: "corrupt",
      }),
    );
    expect(createViewerPrefsStore(storage, { isDesktop: false }).get().keyboardShortcuts).toBe(
      false,
    );

    storage.setItem(
      "rwbycube:viewer-prefs:v1",
      JSON.stringify({
        keyboardShortcuts: true,
      }),
    );
    expect(createViewerPrefsStore(storage, { isDesktop: false }).get().keyboardShortcuts).toBe(
      true,
    );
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
        shortcuts: {
          "move.R": "BadKeyCombo+",
          "action.undo": null,
          "action.hint": "Alt+h",
        },
      }),
    );

    const store = createViewerPrefsStore(storage, { isDesktop: true });
    expect(store.get()).toEqual({
      cameraMode: "free-tumble",
      lightingMode: "glossy",
      scrambleLength: 20,
      showCustomScrambleButton: false,
      soundEnabled: false,
      showActionBar: true,
      showHintButton: false,
      showSolveButton: false,
      showSolvedBanner: true,
      showReplayBar: true,
      keyboardShortcuts: true,
      shortcuts: {
        ...DEFAULT_VIEWER_PREFS.shortcuts,
        "action.undo": null,
        "action.hint": "Alt+H",
      },
      pictureMode: false,
      showControlTips: false,
    });
  });
});
