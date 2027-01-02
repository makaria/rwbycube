import { describe, expect, it, vi } from "vitest";
import rwbyThemeJson from "../../themes/rwby.theme.json" with { type: "json" };
import { createMemoryStorage } from "../libs/store.ts";
import {
  RWBY_CHARACTER_COLORS,
  RWBY_CHIBI_THEME,
  RWBY_DEFAULT_THEME,
  ThemeStore,
  applyThemeOverrides,
  createMemoryThemeImageStore,
  hexToRgba,
  serializeThemeJson,
  shouldAutoAlignCenters,
  themeHasImages,
} from "./index.ts";

describe("RWBY theme presets", () => {
  it("loads default faces and extra characters from themes/rwby.theme.json", () => {
    expect(RWBY_DEFAULT_THEME.id).toBe(rwbyThemeJson.id);
    expect(RWBY_DEFAULT_THEME.faces.R.color).toBe(rwbyThemeJson.faces.R.color);
    expect(RWBY_DEFAULT_THEME.faces.U.color).toBe(rwbyThemeJson.faces.U.color);
    expect(RWBY_DEFAULT_THEME.faces.D.label).toBe("Ozpin");

    expect(RWBY_CHARACTER_COLORS.salem.label).toBe("Salem");
    expect(RWBY_CHARACTER_COLORS.salem.color).toBe(rwbyThemeJson.extraCharacters.salem.color);
    expect(RWBY_CHARACTER_COLORS.cinder.color).toBe(rwbyThemeJson.faces.U.color);

    expect(themeHasImages(RWBY_DEFAULT_THEME)).toBe(false);
    expect(themeHasImages(RWBY_CHIBI_THEME)).toBe(true);
    expect(shouldAutoAlignCenters(RWBY_DEFAULT_THEME)).toBe(false);
    expect(shouldAutoAlignCenters(RWBY_CHIBI_THEME)).toBe(true);
  });

  it("converts 3-digit and 6-digit hex colors to rgba", () => {
    expect(hexToRgba("#CC0000")).toBe("rgba(204, 0, 0, 1)");
    expect(hexToRgba("#0f0", 0.5)).toBe("rgba(0, 255, 0, 0.5)");
    expect(hexToRgba("xyz")).toBeNull();
  });
});

describe("ThemeStore", () => {
  it("saves, persists, imports (with fresh id), deletes, and reports corrupt storage via callback", () => {
    const storage = createMemoryStorage();
    const onRestoreIssue = vi.fn();
    const store = new ThemeStore({ storage, onRestoreIssue });

    expect(store.getActiveTheme().id).toBe(RWBY_DEFAULT_THEME.id);
    expect(store.listThemes()).toHaveLength(3);

    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    const chibi = applyThemeOverrides(
      RWBY_DEFAULT_THEME,
      {
        R: { image: { src: "/assets/chibi/ruby.png", alt: "Chibi Ruby", fit: "cover" } },
        U: { color: "#FF5500" },
        D: { label: RWBY_CHARACTER_COLORS.salem.label, color: RWBY_CHARACTER_COLORS.salem.color },
      },
      { id: "my-rwby-chibi", name: "My RWBY Chibi Pack" },
    );

    store.saveCustomTheme(chibi);
    expect(chibi.faces.R.image?.src).toBe("/assets/chibi/ruby.png");
    expect(chibi.faces.U.rgba).toBe("rgba(255, 85, 0, 1)");
    expect(chibi.faces.D.label).toBe("Salem");

    store.setActiveTheme("my-rwby-chibi");
    expect(listener).toHaveBeenCalledTimes(2);

    const reloaded = new ThemeStore({ storage, onRestoreIssue });
    expect(reloaded.getActiveTheme().id).toBe("my-rwby-chibi");

    const exported = serializeThemeJson(reloaded.getThemeById("my-rwby-chibi")!);
    expect(reloaded.deleteCustomTheme("my-rwby-chibi")).toBe(true);
    expect(reloaded.getActiveTheme().id).toBe(RWBY_DEFAULT_THEME.id);

    const imported = reloaded.importThemeJson(exported);
    expect(imported.id).toMatch(/^imported-/);
    expect(imported.builtIn).toBe(false);
    expect(onRestoreIssue).not.toHaveBeenCalled();
    unsub();

    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem("rwbycube:themes:v1", "{bad-json");
    new ThemeStore({ storage: corruptStorage, onRestoreIssue });
    expect(onRestoreIssue).toHaveBeenCalledWith("themes");
  });

  it("automatically garbage-collects orphaned face images on save and delete", async () => {
    const storage = createMemoryStorage();
    const imageStore = createMemoryThemeImageStore({
      "shared-key": "data:image/png;base64,shared",
      "unique-a": "data:image/png;base64,a",
      "unique-b": "data:image/png;base64,b",
    });
    const store = new ThemeStore({ storage, imageStore });

    const themeA = applyThemeOverrides(
      RWBY_DEFAULT_THEME,
      {
        U: { image: { src: "idb:shared-key", alt: "U" } },
        D: { image: { src: "idb:unique-a", alt: "D" } },
      },
      { id: "theme-a", name: "Theme A" },
    );
    const themeB = applyThemeOverrides(
      RWBY_DEFAULT_THEME,
      {
        U: { image: { src: "idb:shared-key", alt: "U" } },
        R: { image: { src: "idb:unique-b", alt: "R" } },
      },
      { id: "theme-b", name: "Theme B" },
    );

    store.saveCustomTheme(themeA);
    store.saveCustomTheme(themeB);

    // Replacing unique-a on save removes only unique-a
    store.saveCustomTheme(
      applyThemeOverrides(themeA, { D: { image: null } }),
    );
    await Promise.resolve();
    expect(imageStore.keys().sort()).toEqual(["shared-key", "unique-b"]);

    // Deleting theme-b removes unique-b but preserves shared-key still used by theme-a
    store.deleteCustomTheme("theme-b");
    await Promise.resolve();
    expect(imageStore.keys()).toEqual(["shared-key"]);

    // Deleting theme-a finally removes shared-key
    store.deleteCustomTheme("theme-a");
    await Promise.resolve();
    expect(imageStore.keys()).toEqual([]);
  });
});
