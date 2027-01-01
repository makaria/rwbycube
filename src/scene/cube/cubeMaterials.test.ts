import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { RWBY_CHIBI_THEME } from "../../themes/index.ts";
import { CubeMaterialBank, computeContainDrawRect } from "./cubeMaterials.ts";

describe("scene/cubeMaterials", () => {
  it("computes aspect-preserving contain draw rectangles", () => {
    expect(computeContainDrawRect(512, 512, 512)).toEqual({
      dx: 0,
      dy: 0,
      drawW: 512,
      drawH: 512,
    });

    // Portrait 300x600 inside 512x512 -> 256x512 centered horizontally
    expect(computeContainDrawRect(300, 600, 512)).toEqual({
      dx: 128,
      dy: 0,
      drawW: 256,
      drawH: 512,
    });

    // Landscape 800x400 inside 512x512 -> 512x256 centered vertically
    expect(computeContainDrawRect(800, 400, 512)).toEqual({
      dx: 0,
      dy: 128,
      drawW: 512,
      drawH: 256,
    });

    // Invalid dimensions fall back safely to full square
    expect(computeContainDrawRect(0, 0, 512)).toEqual({
      dx: 0,
      dy: 0,
      drawW: 512,
      drawH: 512,
    });
  });

  it("invokes constructor onTextureReady callback for initial image themes", () => {
    const callbacks: Array<(tex: THREE.Texture) => void> = [];
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, "load")
      .mockImplementation((_url, onLoad) => {
        if (onLoad) callbacks.push(onLoad);
        return new THREE.Texture();
      });

    try {
      const onTextureReady = vi.fn();
      const bank = new CubeMaterialBank(RWBY_CHIBI_THEME, { onTextureReady });
      expect(callbacks).toHaveLength(6);

      // Simulate subsequent setTheme(sameTheme) call without a callback:
      // signatures match so no duplicate load is triggered.
      bank.applyTheme(RWBY_CHIBI_THEME);
      expect(callbacks).toHaveLength(6);

      for (const cb of callbacks) {
        cb(new THREE.Texture());
      }
      expect(onTextureReady).toHaveBeenCalledTimes(6);

      bank.dispose();
    } finally {
      loadSpy.mockRestore();
    }
  });
});
