import { describe, expect, it } from "vitest";
import { createMemoryStorage } from "../libs/store.ts";
import { RWBY_DEFAULT_THEME } from "./presets.ts";
import {
  ThemeDraftSession,
  createThemeDraft,
  extractThemeImageKeys,
  findLowContrastPair,
  findOrphanedImageKeys,
  parseImportedThemeJson,
} from "./themeDraft.ts";
import { ThemeStore, createMemoryThemeImageStore } from "./themeStore.ts";

describe("themes/themeDraft", () => {
  it("clones built-in themes into custom drafts", () => {
    const draft = createThemeDraft(RWBY_DEFAULT_THEME);
    expect(draft.builtIn).toBe(false);
    expect(draft.id).not.toBe(RWBY_DEFAULT_THEME.id);
    expect(draft.name).toContain("(Custom)");
  });

  it("detects low-contrast face color pairs", () => {
    expect(findLowContrastPair(RWBY_DEFAULT_THEME)).toBeNull();
    const similar = createThemeDraft(RWBY_DEFAULT_THEME);
    similar.faces.U.color = "#CC0505";
    expect(findLowContrastPair(similar)).toEqual(["U", "R"]);
  });

  it("always assigns a fresh custom id when importing theme JSON", () => {
    const custom = { ...createThemeDraft(RWBY_DEFAULT_THEME), id: "existing-custom-id" };
    const imported = parseImportedThemeJson(
      JSON.stringify(custom),
      new Set(["existing-custom-id"]),
    );
    expect(imported.builtIn).toBe(false);
    expect(imported.id).toMatch(/^imported-/);
    expect(imported.id).not.toBe("existing-custom-id");

    expect(() => parseImportedThemeJson(JSON.stringify({ faces: {} }))).toThrow(
      /missing required face colors/i,
    );
  });

  it("finds orphaned IndexedDB image keys while preserving keys shared by other themes", () => {
    const themeA = createThemeDraft(RWBY_DEFAULT_THEME);
    themeA.faces.U.image = { src: "idb:shared-key", alt: "U" };
    themeA.faces.D.image = { src: "idb:unique-key", alt: "D" };

    const themeB = createThemeDraft(RWBY_DEFAULT_THEME);
    themeB.faces.U.image = { src: "idb:shared-key", alt: "U" };

    expect(extractThemeImageKeys(themeA)).toEqual(["shared-key", "unique-key"]);
    expect(findOrphanedImageKeys(extractThemeImageKeys(themeA), [themeB])).toEqual(["unique-key"]);
    expect(findOrphanedImageKeys(extractThemeImageKeys(themeA), [])).toEqual([
      "shared-key",
      "unique-key",
    ]);
  });

  it("manages transactional face-image uploads, reset, cancel, and commit in ThemeDraftSession", async () => {
    const storage = createMemoryStorage();
    const imageStore = createMemoryThemeImageStore();
    const themeStore = new ThemeStore({ storage, imageStore });

    // Upload, replace, then cancel -> all unsaved keys are cleaned up
    const cancelledSession = new ThemeDraftSession(RWBY_DEFAULT_THEME, themeStore);
    const firstUpload = await cancelledSession.uploadFaceImage("R", "data:image/png;base64,1");
    expect(cancelledSession.isDirty()).toBe(true);
    const secondUpload = await cancelledSession.uploadFaceImage("R", "data:image/png;base64,2");
    await Promise.resolve();
    expect(imageStore.keys()).toEqual([secondUpload.imageSrc.slice(4)]);
    expect(imageStore.keys()).not.toContain(firstUpload.imageSrc.slice(4));

    cancelledSession.cancel();
    await Promise.resolve();
    expect(imageStore.keys()).toEqual([]);

    // Upload & commit -> saved image persists; replacing on a new edit GCs the old one
    const commitSession = new ThemeDraftSession(RWBY_DEFAULT_THEME, themeStore);
    const committedImg = await commitSession.uploadFaceImage("F", "data:image/png;base64,keep");
    const saved = commitSession.commit();
    expect(themeStore.getActiveTheme().id).toBe(saved.id);
    expect(imageStore.keys()).toEqual([committedImg.imageSrc.slice(4)]);

    const editSession = new ThemeDraftSession(saved, themeStore);
    editSession.clearFaceImage("F");
    // Resetting before commit preserves the saved image
    editSession.reset();
    expect(imageStore.keys()).toEqual([committedImg.imageSrc.slice(4)]);

    // Committing the clear triggers ThemeStore GC of the orphaned image
    editSession.clearFaceImage("F");
    editSession.commit();
    await Promise.resolve();
    expect(imageStore.keys()).toEqual([]);
  });
});
