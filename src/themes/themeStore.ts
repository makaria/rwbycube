import { createJsonStore, type JsonStore, type StorageLike } from "../libs/store.ts";
import { BUILT_IN_THEMES, RWBY_DEFAULT_THEME } from "./presets.ts";
import {
  CUBE_FACES,
  type CubeFace,
  type CubeFaceTheme,
  type CubeTheme,
  type CubeThemeOverrides,
} from "./types.ts";

export type { StorageLike } from "../libs/store.ts";

/**
 * Storage adapter seam for custom face images referenced via `idb:<key>`.
 * Production uses IndexedDB (`defaultThemeImageStore`); tests use `createMemoryThemeImageStore()`.
 */
export interface ThemeImageStore {
  save: (key: string, dataUrl: string) => Promise<void>;
  load: (key: string) => Promise<string | null>;
  delete: (key: string) => Promise<void>;
}

export function createMemoryThemeImageStore(
  initial?: Record<string, string>,
): ThemeImageStore & { keys(): string[] } {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    async save(key: string, dataUrl: string): Promise<void> {
      map.set(key, dataUrl);
    },
    async load(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async delete(key: string): Promise<void> {
      map.delete(key);
    },
    keys(): string[] {
      return [...map.keys()];
    },
  };
}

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

/**
 * Single source of truth for whether a theme auto-aligns centers on Standard-mode solve.
 */
export function shouldAutoAlignCenters(theme: CubeTheme): boolean {
  return theme.autoAlignCenters ?? themeHasImages(theme);
}

/**
 * Serializes a cube theme into formatted JSON for export/download.
 */
export function serializeThemeJson(theme: CubeTheme): string {
  return JSON.stringify(theme, null, 2);
}

/**
 * Parses and validates an imported theme JSON string using `isValidCubeTheme()`,
 * always generating a fresh unique custom `id` so imports create a new theme
 * rather than overwriting an existing one.
 */
export function parseImportedThemeJson(
  rawText: string,
  existingIds?: ReadonlySet<string>,
): CubeTheme {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid theme JSON");
  }
  const obj = parsed as Partial<CubeTheme>;
  let nextId = `imported-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  while (existingIds?.has(nextId)) {
    nextId = `imported-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const normalized: CubeTheme = {
    ...(obj as CubeTheme),
    id: nextId,
    builtIn: false,
  };
  if (!isValidCubeTheme(normalized)) {
    throw new Error("Theme JSON is missing required face colors or labels");
  }
  return cloneTheme(normalized);
}

/**
 * Extracts all IndexedDB image keys (`idb:<key>` -> `<key>`) referenced by `theme`.
 */
export function extractThemeImageKeys(theme: CubeTheme): string[] {
  const keys: string[] = [];
  for (const face of CUBE_FACES) {
    const src = theme.faces[face].image?.src;
    if (src?.startsWith("idb:")) {
      keys.push(src.slice(4));
    }
  }
  return keys;
}

/**
 * Returns only the IndexedDB image keys from `candidateKeys` that are no longer
 * referenced by any theme in `remainingThemes`.
 */
export function findOrphanedImageKeys(
  candidateKeys: Iterable<string>,
  remainingThemes: readonly CubeTheme[],
): string[] {
  const used = new Set<string>();
  for (const theme of remainingThemes) {
    for (const key of extractThemeImageKeys(theme)) {
      used.add(key);
    }
  }
  const orphaned: string[] = [];
  const seen = new Set<string>();
  for (const key of candidateKeys) {
    if (!used.has(key) && !seen.has(key)) {
      seen.add(key);
      orphaned.push(key);
    }
  }
  return orphaned;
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

export interface ThemeStoreOptions {
  storage?: StorageLike | null;
  storageKey?: string;
  imageStore?: ThemeImageStore;
  onRestoreIssue?: (source: "themes") => void;
}

/**
 * Deep theme store owning built-in presets, custom themes, active theme selection,
 * persistence, unified JSON import/export, and automatic orphan face-image cleanup.
 */
export class ThemeStore {
  private readonly store: JsonStore<PersistedThemeState>;
  private readonly imageStore?: ThemeImageStore;

  constructor(options?: ThemeStoreOptions) {
    this.imageStore = options?.imageStore;
    this.store = createJsonStore<PersistedThemeState>({
      key: options?.storageKey ?? DEFAULT_STORAGE_KEY,
      storage: options?.storage,
      fallback: () => ({ activeThemeId: RWBY_DEFAULT_THEME.id, customThemes: [] }),
      parse: parsePersistedThemeState,
      onParseError: options?.onRestoreIssue ? () => options.onRestoreIssue!("themes") : undefined,
    });
  }

  getImageStore(): ThemeImageStore | undefined {
    return this.imageStore;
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

  private gcOrphanedImages(candidateKeys: readonly string[], remainingThemes: readonly CubeTheme[]): void {
    if (!this.imageStore || candidateKeys.length === 0) return;
    const orphaned = findOrphanedImageKeys(candidateKeys, remainingThemes);
    for (const key of orphaned) {
      void this.imageStore.delete(key);
    }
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
    const previous = idx >= 0 ? customThemes[idx] : null;
    if (idx >= 0) {
      customThemes[idx] = saved;
    } else {
      customThemes.push(saved);
    }
    this.store.set({ ...state, customThemes });

    if (previous) {
      this.gcOrphanedImages(extractThemeImageKeys(previous), [...BUILT_IN_THEMES, ...customThemes]);
    }
    return cloneTheme(saved);
  }

  deleteCustomTheme(id: string): boolean {
    const state = this.store.get();
    const removed = state.customThemes.find((t) => t.id === id);
    if (!removed) return false;
    const customThemes = state.customThemes.filter((t) => t.id !== id);
    const activeThemeId = state.activeThemeId === id ? RWBY_DEFAULT_THEME.id : state.activeThemeId;
    this.store.set({ activeThemeId, customThemes });
    this.gcOrphanedImages(extractThemeImageKeys(removed), [...BUILT_IN_THEMES, ...customThemes]);
    return true;
  }

  importThemeJson(rawText: string): CubeTheme {
    const existingIds = new Set(this.listThemes().map((t) => t.id));
    const imported = parseImportedThemeJson(rawText, existingIds);
    return this.saveCustomTheme(imported);
  }
}
