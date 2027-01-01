import type { CameraMode, LightingMode } from "../scene/index.ts";
import { reportRestoreIssue } from "./restoreNotice.ts";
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
  showHintButton: true,
  showSolveButton: true,
  showSolvedBanner: true,
  showReplayBar: false,
  keyboardShortcuts: true,
  pictureMode: false,
  showControlTips: true,
};

const STORAGE_KEY = "rwbycube:viewer-prefs:v1";

function parseViewerPrefs(raw: unknown): ViewerPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<ViewerPrefs>;

  const cameraMode: CameraMode =
    candidate.cameraMode === "free-tumble" || candidate.cameraMode === "orbit"
      ? candidate.cameraMode
      : DEFAULT_VIEWER_PREFS.cameraMode;

  const lightingMode: LightingMode =
    candidate.lightingMode === "studio" ||
    candidate.lightingMode === "glossy" ||
    candidate.lightingMode === "unlit"
      ? candidate.lightingMode
      : DEFAULT_VIEWER_PREFS.lightingMode;

  const scrambleLength: ScrambleLength =
    candidate.scrambleLength === 6 ||
    candidate.scrambleLength === 12 ||
    candidate.scrambleLength === 20
      ? candidate.scrambleLength
      : DEFAULT_VIEWER_PREFS.scrambleLength;

  const showCustomScrambleButton =
    typeof candidate.showCustomScrambleButton === "boolean"
      ? candidate.showCustomScrambleButton
      : DEFAULT_VIEWER_PREFS.showCustomScrambleButton;

  const soundEnabled =
    typeof candidate.soundEnabled === "boolean"
      ? candidate.soundEnabled
      : DEFAULT_VIEWER_PREFS.soundEnabled;

  const showActionBar =
    typeof candidate.showActionBar === "boolean"
      ? candidate.showActionBar
      : DEFAULT_VIEWER_PREFS.showActionBar;

  const showHintButton =
    typeof candidate.showHintButton === "boolean"
      ? candidate.showHintButton
      : DEFAULT_VIEWER_PREFS.showHintButton;

  const showSolveButton =
    typeof candidate.showSolveButton === "boolean"
      ? candidate.showSolveButton
      : DEFAULT_VIEWER_PREFS.showSolveButton;

  const showSolvedBanner =
    typeof candidate.showSolvedBanner === "boolean"
      ? candidate.showSolvedBanner
      : DEFAULT_VIEWER_PREFS.showSolvedBanner;

  const showReplayBar =
    typeof candidate.showReplayBar === "boolean"
      ? candidate.showReplayBar
      : DEFAULT_VIEWER_PREFS.showReplayBar;

  const keyboardShortcuts =
    typeof candidate.keyboardShortcuts === "boolean"
      ? candidate.keyboardShortcuts
      : DEFAULT_VIEWER_PREFS.keyboardShortcuts;

  const pictureMode =
    typeof candidate.pictureMode === "boolean"
      ? candidate.pictureMode
      : DEFAULT_VIEWER_PREFS.pictureMode;

  const showControlTips =
    typeof candidate.showControlTips === "boolean"
      ? candidate.showControlTips
      : DEFAULT_VIEWER_PREFS.showControlTips;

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
    pictureMode,
    showControlTips,
  };
}

export function createViewerPrefsStore(storage?: StorageLike | null): JsonStore<ViewerPrefs> {
  return createJsonStore<ViewerPrefs>({
    key: STORAGE_KEY,
    storage,
    fallback: () => ({ ...DEFAULT_VIEWER_PREFS }),
    parse: parseViewerPrefs,
    onParseError: () => reportRestoreIssue("prefs"),
  });
}
