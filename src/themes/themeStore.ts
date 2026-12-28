import { reportRestoreIssue } from "../libs/restoreNotice.ts";
import { createJsonStore, type JsonStore, type StorageLike } from "../libs/store.ts";
import { BUILT_IN_THEMES, RWBY_DEFAULT_THEME } from "./presets.ts";
import {
  CUBE_FACES,
  type CubeFace,
  type CubeFaceTheme,
  type CubeTheme,
  type CubeThemeOverrides,
  type FaceImageConfig,
} from "./types.ts";

export type { StorageLike } from "../libs/store.ts";

interface PersistedThemeState {
  activeThemeId: string;
  customThemes: CubeTheme[];
}

const DEFAULT_STORAGE_KEY = "rwbycube:themes:v1";

export function cloneTheme(theme: CubeTheme): CubeTheme {
  const faces = {} as Record<CubeFace, CubeFaceTheme>;
  for (const face of CUBE_FACES) {
    const f = theme.faces[face];
    faces[face] = {
      ...f,
      accents: f.accents ? [...f.accents] : undefined,
      image: f.image ? { ...f.image } : null,
    };
  }
  return {
    ...theme,
    faces,
    meta: theme.meta
      ? {
          ...theme.meta,
          tags: theme.meta.tags ? [...theme.meta.tags] : undefined,
        }
      : undefined,
  };
}

/**
 * Parses a 3- or 6-digit hex color string into `[r, g, b]` (`0..255`), or `null` if invalid.
 */
export function parseHexRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return null;
}

/**
 * Relative perceived brightness (`0..1`) for contrast comparisons.
 */
export function hexLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

/**
 * Convert a 3- or 6-digit hex color string to an `rgba(r, g, b, a)` string.
 * Returns null if the input is not a valid hex color.
 */
export function hexToRgba(hex: string, alpha = 1): string | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clampedAlpha})`;
}

/**
 * Apply partial per-face overrides (colors and/or images) onto a base theme.
 */
export function applyThemeOverrides(
  baseTheme: CubeTheme,
  overrides: CubeThemeOverrides,
  options?: { id?: string; name?: string; description?: string },
): CubeTheme {
  const next = cloneTheme(baseTheme);
  if (options?.id) next.id = options.id;
  if (options?.name) next.name = options.name;
  if (options?.description !== undefined) next.description = options.description;
  next.builtIn = false;

  for (const face of CUBE_FACES) {
    const patch = overrides[face];
    if (!patch) continue;
    const current = next.faces[face];
    const nextColor = patch.color ?? current.color;
    next.faces[face] = {
      ...current,
      label: patch.label ?? current.label,
      color: nextColor,
      rgba: patch.rgba ?? (patch.color ? hexToRgba(patch.color) ?? current.rgba : current.rgba),
      accents: patch.accents ? [...patch.accents] : current.accents,
      image: patch.image === undefined ? current.image : patch.image ? { ...patch.image } : null,
    };
  }

  return next;
}

/**
 * Basic structural validator for imported theme JSON.
 */
export function isValidCubeTheme(value: unknown): value is CubeTheme {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CubeTheme>;
  if (typeof candidate.id !== "string" || !candidate.id.trim()) return false;
  if (typeof candidate.name !== "string" || !candidate.name.trim()) return false;
  if (
    candidate.stickerGap !== undefined &&
    (typeof candidate.stickerGap !== "number" ||
      !Number.isFinite(candidate.stickerGap) ||
      candidate.stickerGap < 0 ||
      candidate.stickerGap > 1)
  ) {
    return false;
  }
  if (candidate.showFaceLabels !== undefined && typeof candidate.showFaceLabels !== "boolean") {
    return false;
  }
  if (candidate.autoAlignCenters !== undefined && typeof candidate.autoAlignCenters !== "boolean") {
    return false;
  }
  if (!candidate.faces || typeof candidate.faces !== "object") return false;

  for (const face of CUBE_FACES) {
    const f = candidate.faces[face];
    if (!f || typeof f !== "object") return false;
    if (f.face !== face) return false;
    if (typeof f.label !== "string") return false;
    if (typeof f.color !== "string" || !hexToRgba(f.color)) return false;
    if (f.image !== undefined && f.image !== null) {
      if (typeof f.image !== "object" || typeof f.image.src !== "string" || !f.image.src.trim()) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Returns true if any face in `theme` has an image configured.
 */
export function themeHasImages(theme: CubeTheme): boolean {
  return CUBE_FACES.some((face) => Boolean(theme.faces[face].image?.src));
}

function parsePersistedThemeState(raw: unknown): PersistedThemeState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<PersistedThemeState>;
  const customThemes = Array.isArray(candidate.customThemes)
    ? candidate.customThemes.filter(isValidCubeTheme).map((t) => ({ ...cloneTheme(t), builtIn: false }))
    : [];

  const hasTheme = (id: string): boolean =>
    BUILT_IN_THEMES.some((t) => t.id === id) || customThemes.some((t) => t.id === id);

  const activeThemeId =
    typeof candidate.activeThemeId === "string" && hasTheme(candidate.activeThemeId)
      ? candidate.activeThemeId
      : RWBY_DEFAULT_THEME.id;

  return { activeThemeId, customThemes };
}

/**
 * Manages built-in presets, user-created custom themes (color + image faces),
 * active theme selection, persistence, and JSON import/export.
 */
export class ThemeStore {
  private readonly store: JsonStore<PersistedThemeState>;

  constructor(options?: { storage?: StorageLike | null; storageKey?: string }) {
    this.store = createJsonStore<PersistedThemeState>({
      key: options?.storageKey ?? DEFAULT_STORAGE_KEY,
      storage: options?.storage,
      fallback: () => ({ activeThemeId: RWBY_DEFAULT_THEME.id, customThemes: [] }),
      parse: parsePersistedThemeState,
      onParseError: () => reportRestoreIssue("themes"),
    });
  }

  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }

  listThemes(): CubeTheme[] {
    const { customThemes } = this.store.get();
    return [...BUILT_IN_THEMES.map(cloneTheme), ...customThemes.map(cloneTheme)];
  }

  getThemeById(id: string): CubeTheme | undefined {
    const builtIn = BUILT_IN_THEMES.find((t) => t.id === id);
    if (builtIn) return cloneTheme(builtIn);
    const custom = this.store.get().customThemes.find((t) => t.id === id);
    return custom ? cloneTheme(custom) : undefined;
  }

  getActiveTheme(): CubeTheme {
    return this.getThemeById(this.store.get().activeThemeId) ?? cloneTheme(RWBY_DEFAULT_THEME);
  }

  setActiveTheme(id: string): CubeTheme {
    const theme = this.getThemeById(id);
    if (!theme) {
      throw new Error(`Unknown theme id: "${id}"`);
    }
    const state = this.store.get();
    this.store.set({ ...state, activeThemeId: id });
    return theme;
  }

  saveCustomTheme(theme: CubeTheme): CubeTheme {
    if (BUILT_IN_THEMES.some((t) => t.id === theme.id)) {
      throw new Error(`Cannot overwrite built-in theme "${theme.id}". Choose a new id.`);
    }
    if (!isValidCubeTheme(theme)) {
      throw new Error("Invalid cube theme configuration.");
    }
    const saved: CubeTheme = { ...cloneTheme(theme), builtIn: false };
    const state = this.store.get();
    const customThemes = [...state.customThemes];
    const idx = customThemes.findIndex((t) => t.id === saved.id);
    if (idx >= 0) {
      customThemes[idx] = saved;
    } else {
      customThemes.push(saved);
    }
    this.store.set({ ...state, customThemes });
    return cloneTheme(saved);
  }

  createCustomThemeFrom(
    baseThemeId: string,
    options: { id: string; name: string; description?: string; overrides?: CubeThemeOverrides },
  ): CubeTheme {
    const base = this.getThemeById(baseThemeId);
    if (!base) {
      throw new Error(`Unknown base theme id: "${baseThemeId}"`);
    }
    const custom = applyThemeOverrides(base, options.overrides ?? {}, options);
    return this.saveCustomTheme(custom);
  }

  updateFace(
    customThemeId: string,
    face: CubeFace,
    patch: { label?: string; color?: string; rgba?: string; accents?: string[]; image?: FaceImageConfig | null },
  ): CubeTheme {
    const existing = this.store.get().customThemes.find((t) => t.id === customThemeId);
    if (!existing) {
      throw new Error(`Custom theme "${customThemeId}" not found.`);
    }
    const updated = applyThemeOverrides(existing, { [face]: patch });
    return this.saveCustomTheme(updated);
  }

  deleteCustomTheme(id: string): boolean {
    const state = this.store.get();
    const idx = state.customThemes.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    const customThemes = state.customThemes.filter((t) => t.id !== id);
    const activeThemeId = state.activeThemeId === id ? RWBY_DEFAULT_THEME.id : state.activeThemeId;
    this.store.set({ activeThemeId, customThemes });
    return true;
  }

  exportThemeJson(id: string): string {
    const theme = this.getThemeById(id);
    if (!theme) {
      throw new Error(`Unknown theme id: "${id}"`);
    }
    return JSON.stringify(theme, null, 2);
  }

  importThemeJson(json: string): CubeTheme {
    const parsed: unknown = JSON.parse(json);
    if (!isValidCubeTheme(parsed)) {
      throw new Error("Imported JSON is not a valid CubeTheme.");
    }
    return this.saveCustomTheme(parsed);
  }
}
