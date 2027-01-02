import blakeArt from "../assets/chibi/blake.png";
import cinderArt from "../assets/chibi/cinder.png";
import ozpinArt from "../assets/chibi/ozpin.png";
import rubyArt from "../assets/chibi/ruby.png";
import weissArt from "../assets/chibi/weiss.png";
import yangArt from "../assets/chibi/yang.png";
import rwbyThemeJson from "../../themes/rwby.theme.json" with { type: "json" };
import type { CubeFace, CubeFaceTheme, CubeTheme } from "./types.ts";

/**
 * Compressed 512x512 transparent RWBY Chibi character portraits for the built-in
 * 3x3 picture theme.
 */
const RWBY_CHIBI_FACE_ART = {
  ruby: rubyArt,
  weiss: weissArt,
  blake: blakeArt,
  yang: yangArt,
  cinder: cinderArt,
  ozpin: ozpinArt,
} as const;

function toFaceTheme(
  face: CubeFace,
  entry: { label: string; color: string; rgba?: string; accents?: readonly string[]; image?: null },
): CubeFaceTheme {
  return {
    face,
    label: entry.label,
    color: entry.color,
    rgba: entry.rgba,
    accents: entry.accents ? [...entry.accents] : undefined,
    image: entry.image ?? null,
  };
}

/**
 * Shared character color definitions derived from `themes/rwby.theme.json`.
 */
export const RWBY_CHARACTER_COLORS = {
  ruby: {
    label: rwbyThemeJson.faces.R.label,
    color: rwbyThemeJson.faces.R.color,
    rgba: rwbyThemeJson.faces.R.rgba,
    accents: [...rwbyThemeJson.faces.R.accents],
  },
  weiss: {
    label: rwbyThemeJson.faces.L.label,
    color: rwbyThemeJson.faces.L.color,
    rgba: rwbyThemeJson.faces.L.rgba,
    accents: [...rwbyThemeJson.faces.L.accents],
  },
  blake: {
    label: rwbyThemeJson.faces.F.label,
    color: rwbyThemeJson.faces.F.color,
    rgba: rwbyThemeJson.faces.F.rgba,
    accents: [...rwbyThemeJson.faces.F.accents],
  },
  yang: {
    label: rwbyThemeJson.faces.B.label,
    color: rwbyThemeJson.faces.B.color,
    rgba: rwbyThemeJson.faces.B.rgba,
    accents: [...rwbyThemeJson.faces.B.accents],
  },
  cinder: {
    label: rwbyThemeJson.faces.U.label,
    color: rwbyThemeJson.faces.U.color,
    rgba: rwbyThemeJson.faces.U.rgba,
    accents: [...rwbyThemeJson.faces.U.accents],
  },
  ozpin: {
    label: rwbyThemeJson.faces.D.label,
    color: rwbyThemeJson.faces.D.color,
    rgba: rwbyThemeJson.faces.D.rgba,
    accents: [...rwbyThemeJson.faces.D.accents],
  },
  salem: {
    label: rwbyThemeJson.extraCharacters.salem.label,
    color: rwbyThemeJson.extraCharacters.salem.color,
    rgba: rwbyThemeJson.extraCharacters.salem.rgba,
    accents: [...rwbyThemeJson.extraCharacters.salem.accents],
  },
} as const satisfies Record<string, Omit<CubeFaceTheme, "face">>;

/**
 * Default RWBY cube theme loaded from `themes/rwby.theme.json`:
 * - Red vs White (R vs L): Ruby vs Weiss
 * - Black vs Yellow (F vs B): Blake vs Yang
 * - Ember Orange vs Emerald Green (U vs D): Cinder vs Ozpin
 */
export const RWBY_DEFAULT_THEME: CubeTheme = {
  id: rwbyThemeJson.id,
  name: rwbyThemeJson.name,
  description: rwbyThemeJson.description,
  builtIn: true,
  faces: {
    R: toFaceTheme("R", rwbyThemeJson.faces.R),
    L: toFaceTheme("L", rwbyThemeJson.faces.L),
    F: toFaceTheme("F", rwbyThemeJson.faces.F),
    B: toFaceTheme("B", rwbyThemeJson.faces.B),
    U: toFaceTheme("U", rwbyThemeJson.faces.U),
    D: toFaceTheme("D", rwbyThemeJson.faces.D),
  },
  meta: {
    tags: ["rwby", "default", "characters"],
  },
};

/**
 * Classic speedcube color scheme for comparison or fallback.
 */
export const CLASSIC_CUBE_THEME: CubeTheme = {
  id: "classic",
  name: "Classic Cube",
  description: "Standard White/Yellow, Red/Orange, Green/Blue cube colors.",
  builtIn: true,
  faces: {
    U: { face: "U", label: "White", color: "#FFFFFF", rgba: "rgba(255, 255, 255, 1)", image: null },
    D: { face: "D", label: "Yellow", color: "#FFD500", rgba: "rgba(255, 213, 0, 1)", image: null },
    F: { face: "F", label: "Green", color: "#009B48", rgba: "rgba(0, 155, 72, 1)", image: null },
    B: { face: "B", label: "Blue", color: "#0046AD", rgba: "rgba(0, 70, 173, 1)", image: null },
    R: { face: "R", label: "Red", color: "#B71234", rgba: "rgba(183, 18, 52, 1)", image: null },
    L: { face: "L", label: "Orange", color: "#FF5800", rgba: "rgba(255, 88, 0, 1)", image: null },
  },
  meta: {
    tags: ["classic"],
  },
};

export const RWBY_CHIBI_THEME: CubeTheme = {
  id: "rwby-chibi",
  name: "RWBY Chibi (3×3 Picture)",
  description: "Full-face 3×3 character emblems & portraits where center orientation matters.",
  builtIn: true,
  stickerGap: 0.2,
  autoAlignCenters: true,
  faces: {
    R: {
      ...RWBY_DEFAULT_THEME.faces.R,
      image: { src: RWBY_CHIBI_FACE_ART.ruby, alt: "Chibi Ruby", layout: "full-face" },
    },
    L: {
      ...RWBY_DEFAULT_THEME.faces.L,
      image: { src: RWBY_CHIBI_FACE_ART.weiss, alt: "Chibi Weiss", layout: "full-face" },
    },
    F: {
      ...RWBY_DEFAULT_THEME.faces.F,
      image: { src: RWBY_CHIBI_FACE_ART.blake, alt: "Chibi Blake", layout: "full-face" },
    },
    B: {
      ...RWBY_DEFAULT_THEME.faces.B,
      image: { src: RWBY_CHIBI_FACE_ART.yang, alt: "Chibi Yang", layout: "full-face" },
    },
    U: {
      ...RWBY_DEFAULT_THEME.faces.U,
      image: { src: RWBY_CHIBI_FACE_ART.cinder, alt: "Chibi Cinder", layout: "full-face" },
    },
    D: {
      ...RWBY_DEFAULT_THEME.faces.D,
      image: { src: RWBY_CHIBI_FACE_ART.ozpin, alt: "Chibi Ozpin", layout: "full-face" },
    },
  },
  meta: {
    tags: ["rwby", "chibi", "picture"],
  },
};

export const BUILT_IN_THEMES: readonly CubeTheme[] = [
  RWBY_DEFAULT_THEME,
  RWBY_CHIBI_THEME,
  CLASSIC_CUBE_THEME,
] as const;
