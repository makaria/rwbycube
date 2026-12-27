/**
 * Standard 3x3 magic cube face identifiers.
 * Opposite pairs: U/D, F/B, R/L.
 */
export type CubeFace = "U" | "D" | "F" | "B" | "R" | "L";

export const CUBE_FACES: readonly CubeFace[] = ["U", "D", "F", "B", "R", "L"] as const;

export const OPPOSITE_FACE: Readonly<Record<CubeFace, CubeFace>> = {
  U: "D",
  D: "U",
  F: "B",
  B: "F",
  R: "L",
  L: "R",
};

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
