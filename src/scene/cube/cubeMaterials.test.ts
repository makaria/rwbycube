import { describe, expect, it } from "vitest";
import { computeContainDrawRect } from "./cubeMaterials.ts";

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
});
