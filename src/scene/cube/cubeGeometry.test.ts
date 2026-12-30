import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { createSolvedCube } from "../../engine/index.ts";
import { RWBY_DEFAULT_THEME } from "../../themes/index.ts";
import {
  CORE_RADIUS,
  CUBIE_BEVEL_RADIUS,
  CUBIE_SIZE,
  STICKER_SIZE,
  computeCubeGapMetrics,
  createCubeMeshRig,
} from "./cubeGeometry.ts";
import { CubeMaterialBank } from "./cubeMaterials.ts";

describe("scene/cubeGeometry", () => {
  it("lazily creates sliced 3x3 sticker geometries only for full-face themes and disposes cleanly", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const rig = createCubeMeshRig(createSolvedCube(), materials);

    try {
      const stickerMeshes = rig.pickableMeshes.filter(
        (mesh) => mesh.geometry instanceof THREE.ShapeGeometry,
      );
      expect(stickerMeshes.length).toBe(54);
      const uniqueInitialGeos = new Set(stickerMeshes.map((m) => m.geometry));
      expect(uniqueInitialGeos.size).toBe(1);

      const layoutSpy = vi.spyOn(materials, "getFaceImageLayout").mockReturnValue("full-face");
      rig.syncMaterials(materials);
      layoutSpy.mockRestore();

      const uniqueSlicedGeos = new Set(stickerMeshes.map((m) => m.geometry));
      expect(uniqueSlicedGeos.size).toBe(9);

      // Rebuilding geometries on gap change with a full-face theme keeps all 9 slices distinct.
      const resizeLayoutSpy = vi.spyOn(materials, "getFaceImageLayout").mockReturnValue("full-face");
      rig.setStickerGap(0.2);
      resizeLayoutSpy.mockRestore();
      const uniqueResizedGeos = new Set(stickerMeshes.map((m) => m.geometry));
      expect(uniqueResizedGeos.size).toBe(9);
      for (const geo of uniqueSlicedGeos) {
        expect(uniqueResizedGeos.has(geo)).toBe(false);
      }
    } finally {
      rig.dispose();
      materials.dispose();
    }
  });

  it("uses a spherical inner core strictly inside the rotating slice bevel boundary", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const rig = createCubeMeshRig(createSolvedCube(), materials);

    try {
      const coreMesh = rig.cubeGroup.children.find(
        (child): child is THREE.Mesh => child instanceof THREE.Mesh,
      );
      expect(coreMesh).toBeDefined();

      const posAttr = coreMesh!.geometry.attributes.position;
      expect(posAttr.count).toBeGreaterThan(0);

      const bevelBoundary = 1 + CUBIE_SIZE / 2 - CUBIE_BEVEL_RADIUS;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);
        const dist = Math.hypot(x, y, z);
        expect(dist).toBeLessThanOrEqual(CORE_RADIUS + 1e-6);
        expect(dist).toBeLessThan(bevelBoundary);
      }

      // Covers the inner cavity (> 0.525) and interior cross-seam intersections (> sqrt(0.5)).
      expect(CORE_RADIUS).toBeGreaterThan(1 - CUBIE_SIZE / 2);
      expect(CORE_RADIUS).toBeGreaterThan(Math.SQRT1_2);

      // All 26 exterior cubies (including LDF at -1,-1,1) and 54 stickers are built.
      expect(rig.cubieGroups.size).toBe(26);
      expect(rig.cubieGroups.has("-1,-1,1")).toBe(true);
      let stickerCount = 0;
      for (const group of rig.cubieGroups.values()) {
        stickerCount += group.children.length - 1;
      }
      expect(stickerCount).toBe(54);

      // Dynamic gap adjustment updates sticker positions cleanly without throwing.
      rig.setStickerGap(0);
      const seamless = computeCubeGapMetrics(0);
      expect(seamless.stickerSize).toBeCloseTo(0.992, 3);
      expect(seamless.cubieSize - seamless.stickerSize).toBeLessThan(0.01);

      const standard = computeCubeGapMetrics(1);
      expect(standard.stickerSize).toBeCloseTo(STICKER_SIZE, 5);
    } finally {
      rig.dispose();
      materials.dispose();
    }
  });
});
