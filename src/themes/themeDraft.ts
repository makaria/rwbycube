import {
  cloneTheme,
  extractThemeImageKeys,
  findOrphanedImageKeys,
  parseHexRgb,
  parseImportedThemeJson,
  type ThemeImageStore,
  type ThemeStore,
} from "./themeStore.ts";
import { CUBE_FACES, type CubeFace, type CubeTheme } from "./types.ts";

export { extractThemeImageKeys, findOrphanedImageKeys, parseImportedThemeJson };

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
 * Transactional editing session owning draft state and temporary uploaded face-image
 * cleanup across upload, replace, clear, import, reset, cancel, and commit.
 */
export class ThemeDraftSession {
  private readonly themeStore: ThemeStore;
  private readonly imageStore?: ThemeImageStore;
  private readonly initialDraft: CubeTheme;
  private readonly uploadedKeys = new Set<string>();
  private draft: CubeTheme;

  constructor(source: CubeTheme, themeStore: ThemeStore, options?: { forceNew?: boolean; imageStore?: ThemeImageStore }) {
    this.themeStore = themeStore;
    this.imageStore = options?.imageStore ?? themeStore.getImageStore();
    this.initialDraft = createThemeDraft(source, options?.forceNew ?? false);
    this.draft = cloneTheme(this.initialDraft);
  }

  getDraft(): CubeTheme {
    return this.draft;
  }

  getInitialDraft(): CubeTheme {
    return this.initialDraft;
  }

  isDirty(): boolean {
    return JSON.stringify(this.draft) !== JSON.stringify(this.initialDraft);
  }

  setDraft(next: CubeTheme): CubeTheme {
    this.draft = next;
    return this.draft;
  }

  private deleteKeys(keys: Iterable<string>): void {
    if (!this.imageStore) return;
    for (const key of keys) {
      void this.imageStore.delete(key);
    }
  }

  private releasePreviousFaceKey(face: CubeFace): void {
    const src = this.draft.faces[face].image?.src;
    if (!src?.startsWith("idb:")) return;
    const oldKey = src.slice(4);
    if (this.uploadedKeys.has(oldKey)) {
      this.uploadedKeys.delete(oldKey);
      this.deleteKeys([oldKey]);
    }
  }

  async uploadFaceImage(
    face: CubeFace,
    dataUrl: string,
  ): Promise<{ draft: CubeTheme; imageSrc: string; dataUrl: string }> {
    const imageKey = `${this.draft.id}:${face}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    if (this.imageStore) {
      await this.imageStore.save(imageKey, dataUrl);
    }
    this.uploadedKeys.add(imageKey);
    const imageSrc = `idb:${imageKey}`;

    this.releasePreviousFaceKey(face);
    const cur = this.draft.faces[face];
    this.draft = {
      ...this.draft,
      faces: {
        ...this.draft.faces,
        [face]: {
          ...cur,
          image: {
            src: imageSrc,
            alt: cur.label,
            layout: cur.image?.layout ?? "full-face",
          },
        },
      },
    };
    return { draft: this.draft, imageSrc, dataUrl };
  }

  clearFaceImage(face: CubeFace): CubeTheme {
    this.releasePreviousFaceKey(face);
    const cur = this.draft.faces[face];
    this.draft = {
      ...this.draft,
      faces: {
        ...this.draft.faces,
        [face]: { ...cur, image: null },
      },
    };
    return this.draft;
  }

  importJson(rawText: string): CubeTheme {
    const existingIds = new Set(this.themeStore.listThemes().map((t) => t.id));
    const imported = parseImportedThemeJson(rawText, existingIds);
    this.deleteKeys(this.uploadedKeys);
    this.uploadedKeys.clear();
    this.draft = imported;
    return this.draft;
  }

  reset(): CubeTheme {
    this.deleteKeys(this.uploadedKeys);
    this.uploadedKeys.clear();
    this.draft = cloneTheme(this.initialDraft);
    return this.draft;
  }

  cancel(): void {
    this.deleteKeys(this.uploadedKeys);
    this.uploadedKeys.clear();
  }

  commit(): CubeTheme {
    const saved = this.themeStore.saveCustomTheme(this.draft);
    this.themeStore.setActiveTheme(saved.id);
    // Any key referenced by the saved theme is now owned by ThemeStore.
    this.uploadedKeys.clear();
    return saved;
  }
}
