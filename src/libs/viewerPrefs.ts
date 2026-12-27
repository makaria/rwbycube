import type { CameraMode, LightingMode } from "../scene/index.ts";
import { createJsonStore, type JsonStore, type StorageLike } from "./store.ts";

export interface ViewerPrefs {
  readonly cameraMode: CameraMode;
  readonly lightingMode: LightingMode;
  readonly showFaceLabels: boolean;
  readonly soundEnabled: boolean;
}

export const DEFAULT_VIEWER_PREFS: ViewerPrefs = {
  cameraMode: "orbit",
  lightingMode: "studio",
  showFaceLabels: false,
  soundEnabled: false,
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

  const showFaceLabels =
    typeof candidate.showFaceLabels === "boolean"
      ? candidate.showFaceLabels
      : DEFAULT_VIEWER_PREFS.showFaceLabels;

  const soundEnabled =
    typeof candidate.soundEnabled === "boolean"
      ? candidate.soundEnabled
      : DEFAULT_VIEWER_PREFS.soundEnabled;

  return { cameraMode, lightingMode, showFaceLabels, soundEnabled };
}

export function createViewerPrefsStore(storage?: StorageLike | null): JsonStore<ViewerPrefs> {
  return createJsonStore<ViewerPrefs>({
    key: STORAGE_KEY,
    storage,
    fallback: () => ({ ...DEFAULT_VIEWER_PREFS }),
    parse: parseViewerPrefs,
  });
}
