import { describe, expect, it, vi } from "vitest";
import rwbyThemeJson from "../../themes/rwby.theme.json" with { type: "json" };
import { createMemoryStorage } from "../libs/store.ts";
import {
  RWBY_CHARACTER_COLORS,
  RWBY_CHIBI_THEME,
  RWBY_DEFAULT_THEME,
  ThemeStore,
  hexToRgba,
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
  });

  it("converts 3-digit and 6-digit hex colors to rgba", () => {
    expect(hexToRgba("#CC0000")).toBe("rgba(204, 0, 0, 1)");
    expect(hexToRgba("#0f0", 0.5)).toBe("rgba(0, 255, 0, 0.5)");
    expect(hexToRgba("xyz")).toBeNull();
  });
});

describe("ThemeStore", () => {
  it("creates, persists, updates, exports, imports, and deletes custom themes", () => {
    const storage = createMemoryStorage();
    const store = new ThemeStore({ storage });

    expect(store.getActiveTheme().id).toBe(RWBY_DEFAULT_THEME.id);
    expect(store.listThemes()).toHaveLength(3);

    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    const chibi = store.createCustomThemeFrom(RWBY_DEFAULT_THEME.id, {
      id: "my-rwby-chibi",
      name: "My RWBY Chibi Pack",
      overrides: {
        R: { image: { src: "/assets/chibi/ruby.png", alt: "Chibi Ruby", fit: "cover" } },
        U: { color: "#FF5500" },
        D: { label: RWBY_CHARACTER_COLORS.salem.label, color: RWBY_CHARACTER_COLORS.salem.color },
      },
    });

    expect(chibi.faces.R.image?.src).toBe("/assets/chibi/ruby.png");
    expect(chibi.faces.U.rgba).toBe("rgba(255, 85, 0, 1)");
    expect(chibi.faces.D.label).toBe("Salem");

    store.updateFace("my-rwby-chibi", "L", { label: "Chibi Weiss" });
    store.setActiveTheme("my-rwby-chibi");
    expect(listener).toHaveBeenCalledTimes(3);

    const reloaded = new ThemeStore({ storage });
    expect(reloaded.getActiveTheme().id).toBe("my-rwby-chibi");
    expect(reloaded.getActiveTheme().faces.L.label).toBe("Chibi Weiss");

    const exported = reloaded.exportThemeJson("my-rwby-chibi");
    expect(reloaded.deleteCustomTheme("my-rwby-chibi")).toBe(true);
    expect(reloaded.getActiveTheme().id).toBe(RWBY_DEFAULT_THEME.id);

    const imported = reloaded.importThemeJson(exported);
    expect(imported.id).toBe("my-rwby-chibi");
    unsub();
  });
});
