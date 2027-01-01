import type { CameraMode, LightingMode } from "../scene/index.ts";
import { reportRestoreIssue } from "./restoreNotice.ts";
import {
  DEFAULT_SHORTCUTS,
  parseShortcutMap,
  type ShortcutMap,
} from "./shortcuts.ts";
import { createJsonStore, type JsonStore, type StorageLike } from "./store.ts";

export type ScrambleLength = 6 | 12 | 20;

export interface ViewerPrefs {
  readonly cameraMode: CameraMode;
  readonly lightingMode: LightingMode;
  readonly scrambleLength: ScrambleLength;
  readonly showCustomScrambleButton: boolean;
  readonly soundEnabled: boolean;
  readonly showActionBar: boolean;
  readonly showHintButton: boolean;
  readonly showSolveButton: boolean;
  readonly showSolvedBanner: boolean;
  readonly showReplayBar: boolean;
  readonly keyboardShortcuts: boolean;
  readonly shortcuts: ShortcutMap;
  readonly pictureMode: boolean;
  readonly showControlTips: boolean;
}

export const DEFAULT_VIEWER_PREFS: ViewerPrefs = {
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
  shortcuts: DEFAULT_SHORTCUTS,
  pictureMode: false,
  showControlTips: false,
};

export function detectDesktopViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(min-width: 1024px)").matches;
}

export function getDefaultViewerPrefs(isDesktop: boolean = detectDesktopViewport()): ViewerPrefs {
  return {
    ...DEFAULT_VIEWER_PREFS,
    keyboardShortcuts: isDesktop,
    shortcuts: { ...DEFAULT_SHORTCUTS },
  };
}

const STORAGE_KEY = "rwbycube:viewer-prefs:v1";

function parseViewerPrefs(raw: unknown, defaults: ViewerPrefs): ViewerPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<ViewerPrefs>;

  const cameraMode: CameraMode =
    candidate.cameraMode === "free-tumble" || candidate.cameraMode === "orbit"
      ? candidate.cameraMode
      : defaults.cameraMode;

  const lightingMode: LightingMode =
    candidate.lightingMode === "studio" ||
    candidate.lightingMode === "glossy" ||
    candidate.lightingMode === "unlit"
      ? candidate.lightingMode
      : defaults.lightingMode;

  const scrambleLength: ScrambleLength =
    candidate.scrambleLength === 6 ||
    candidate.scrambleLength === 12 ||
    candidate.scrambleLength === 20
      ? candidate.scrambleLength
      : defaults.scrambleLength;

  const showCustomScrambleButton =
    typeof candidate.showCustomScrambleButton === "boolean"
      ? candidate.showCustomScrambleButton
      : defaults.showCustomScrambleButton;

  const soundEnabled =
    typeof candidate.soundEnabled === "boolean"
      ? candidate.soundEnabled
      : defaults.soundEnabled;

  const showActionBar =
    typeof candidate.showActionBar === "boolean"
      ? candidate.showActionBar
      : defaults.showActionBar;

  const showHintButton =
    typeof candidate.showHintButton === "boolean"
      ? candidate.showHintButton
      : defaults.showHintButton;

  const showSolveButton =
    typeof candidate.showSolveButton === "boolean"
      ? candidate.showSolveButton
      : defaults.showSolveButton;

  const showSolvedBanner =
    typeof candidate.showSolvedBanner === "boolean"
      ? candidate.showSolvedBanner
      : defaults.showSolvedBanner;

  const showReplayBar =
    typeof candidate.showReplayBar === "boolean"
      ? candidate.showReplayBar
      : defaults.showReplayBar;

  const keyboardShortcuts =
    typeof candidate.keyboardShortcuts === "boolean"
      ? candidate.keyboardShortcuts
      : defaults.keyboardShortcuts;

  const shortcuts = parseShortcutMap(candidate.shortcuts);

  const pictureMode =
    typeof candidate.pictureMode === "boolean"
      ? candidate.pictureMode
      : defaults.pictureMode;

  const showControlTips =
    typeof candidate.showControlTips === "boolean"
      ? candidate.showControlTips
      : defaults.showControlTips;

  return {
    cameraMode,
    lightingMode,
    scrambleLength,
    showCustomScrambleButton,
    soundEnabled,
    showActionBar,
    showHintButton,
    showSolveButton,
    showSolvedBanner,
    showReplayBar,
    keyboardShortcuts,
    shortcuts,
    pictureMode,
    showControlTips,
  };
}

export function createViewerPrefsStore(
  storage?: StorageLike | null,
  options?: { isDesktop?: boolean },
): JsonStore<ViewerPrefs> {
  const defaults = getDefaultViewerPrefs(options?.isDesktop);
  return createJsonStore<ViewerPrefs>({
    key: STORAGE_KEY,
    storage,
    fallback: () => ({
      ...defaults,
      shortcuts: { ...defaults.shortcuts },
    }),
    parse: (raw) => parseViewerPrefs(raw, defaults),
    onParseError: () => reportRestoreIssue("prefs"),
  });
}
