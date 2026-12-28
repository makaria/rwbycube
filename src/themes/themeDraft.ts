import { cloneTheme, isValidCubeTheme, parseHexRgb } from "./themeStore.ts";
import { CUBE_FACES, type CubeFace, type CubeTheme } from "./types.ts";

/**
 * Clones a theme into an editable draft, optionally forcing a new custom ID/name.
 */
export function createThemeDraft(source: CubeTheme, forceNew = false): CubeTheme {
  const cloned = cloneTheme(source);
  const shouldCreateNew = forceNew || Boolean(source.builtIn);
  if (!shouldCreateNew) return cloned;

  return {
    ...cloned,
    id: `custom-${Date.now().toString(36)}`,
    name: source.builtIn ? `${source.name} (Custom)` : `${source.name} (Copy)`,
    builtIn: false,
  };
}

/**
 * Returns the first pair of non-image faces whose RGB colors are visually too close
 * under 3D lighting, or `null` if all faces have sufficient contrast.
 */
export function findLowContrastPair(theme: CubeTheme): [CubeFace, CubeFace] | null {
  for (let i = 0; i < CUBE_FACES.length; i++) {
    for (let j = i + 1; j < CUBE_FACES.length; j++) {
      const f1 = CUBE_FACES[i];
      const f2 = CUBE_FACES[j];
      if (theme.faces[f1].image?.src && theme.faces[f2].image?.src) continue;
      const rgb1 = parseHexRgb(theme.faces[f1].color);
      const rgb2 = parseHexRgb(theme.faces[f2].color);
      if (!rgb1 || !rgb2) continue;
      const dist = Math.hypot(
        (rgb1[0] - rgb2[0]) / 255,
        (rgb1[1] - rgb2[1]) / 255,
        (rgb1[2] - rgb2[2]) / 255,
      );
      if (dist < 0.22) return [f1, f2];
    }
  }
  return null;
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
