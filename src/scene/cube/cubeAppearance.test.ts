import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { createSolvedCube } from "../../engine/index.ts";
import { RWBY_CHIBI_THEME, RWBY_DEFAULT_THEME, applyThemeOverrides } from "../../themes/index.ts";
import { CubeAppearance } from "./cubeAppearance.ts";

describe("scene/CubeAppearance", () => {
  it("applies themes and lighting atomically and updates hover half extent for stickerGap", () => {
    const onVisualChange = vi.fn();
    const appearance = new CubeAppearance({
      state: createSolvedCube(),
      theme: RWBY_DEFAULT_THEME,
      lightingMode: "studio",
      maxAnisotropy: 1,
      onVisualChange,
    });

    expect(appearance.getHoverHalfExtent()).toBeCloseTo(1.475, 4);

    const seamless = applyThemeOverrides(RWBY_DEFAULT_THEME, {});
    seamless.stickerGap = 0;
    appearance.applyTheme(seamless);
    expect(appearance.getHoverHalfExtent()).toBeCloseTo(1.498, 4);
    expect(onVisualChange).toHaveBeenCalledTimes(1);

    appearance.setLightingMode("unlit");
    expect(onVisualChange).toHaveBeenCalledTimes(2);

    appearance.dispose();
    // Calls after dispose are safely ignored
    appearance.applyTheme(RWBY_CHIBI_THEME);
    appearance.setLightingMode("glossy");
    expect(onVisualChange).toHaveBeenCalledTimes(2);
  });

  it("suppresses late async texture callbacks after dispose", async () => {
    let resolveImg: ((url: string | null) => void) | undefined;
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, "load")
      .mockImplementation((_url, onLoad) => {
        onLoad?.(new THREE.Texture());
        return new THREE.Texture();
      });

    try {
      const onVisualChange = vi.fn();
      const theme = applyThemeOverrides(RWBY_DEFAULT_THEME, {
        F: { image: { src: "idb:late-key", alt: "Late" } },
      });
      const appearance = new CubeAppearance({
        state: createSolvedCube(),
        theme,
        lightingMode: "studio",
        maxAnisotropy: 1,
        resolveImageSrc: () =>
          new Promise<string | null>((resolve) => {
            resolveImg = resolve;
          }),
        onVisualChange,
      });

      appearance.dispose();
      resolveImg?.("data:image/png;base64,late");
      await Promise.resolve();
      expect(onVisualChange).not.toHaveBeenCalled();
    } finally {
      loadSpy.mockRestore();
    }
  });
});
