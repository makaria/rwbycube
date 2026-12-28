import { CUBE_FACES, OPPOSITE_FACE, type CubeFace } from "../engine/types.ts";

export { CUBE_FACES, OPPOSITE_FACE, type CubeFace };

export type ImageFit = "cover" | "contain" | "fill";
export type FaceImageLayout = "full-face" | "tile";

/**
 * Optional image overlay for a cube face (e.g. a RWBY Chibi character portrait).
 * `src` may be a relative asset path, HTTPS URL, base64 data URL, or `idb:<key>` reference.
 */
export interface FaceImageConfig {
  src: string;
  alt?: string;
  fit?: ImageFit;
  /** `"full-face"` slices one image across all 3x3 stickers; `"tile"` repeats on each sticker. */
  layout?: FaceImageLayout;
  /** 0..1, defaults to 1 */
  opacity?: number;
  /** Scale factor for zooming into the portrait, defaults to 1 */
  scale?: number;
}

export interface CubeFaceTheme {
  face: CubeFace;
  label: string;
  /** Hex color string, e.g. "#CC0000" */
  color: string;
  /** Optional explicit RGBA string; derived from `color` if omitted */
  rgba?: string;
  /** Optional secondary/accent colors for borders, stickers, or UI highlights */
  accents?: string[];
  /** Optional character/custom image displayed on the face */
  image?: FaceImageConfig | null;
}

export interface CubeTheme {
  id: string;
  name: string;
  description?: string;
  /** Whether this theme is built-in (read-only) vs user-created */
  builtIn?: boolean;
  /** Gap between cubie cells: 0 = seamless (full-bleed), 1 = standard speedcube gap (default). */
  stickerGap?: number;
  /** Show face notation & character names on stickers. */
  showFaceLabels?: boolean;
  /** Smoothly rotate twisted center tiles upright after a Standard-mode solve. */
  autoAlignCenters?: boolean;
  faces: Record<CubeFace, CubeFaceTheme>;
  /** Optional metadata for custom packs (e.g., author, version, tags) */
  meta?: {
    author?: string;
    version?: string;
    tags?: string[];
  };
}

export interface CubeFaceOverride {
  label?: string;
  color?: string;
  rgba?: string;
  accents?: string[];
  image?: FaceImageConfig | null;
}

export type CubeThemeOverrides = Partial<Record<CubeFace, CubeFaceOverride>>;
