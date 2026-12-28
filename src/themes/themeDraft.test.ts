import { describe, expect, it } from "vitest";
import { RWBY_DEFAULT_THEME } from "./presets.ts";
import {
  createThemeDraft,
  extractThemeImageKeys,
  findLowContrastPair,
  findOrphanedImageKeys,
  parseImportedThemeJson,
} from "./themeDraft.ts";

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
});
