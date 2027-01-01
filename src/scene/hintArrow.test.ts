import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { HintArrowEffect } from "./hintArrow.ts";

describe("scene/HintArrowEffect", () => {
  it("builds, switches, animates, chooses face vs camera-facing rim arrow, orders outline below core, and disposes", () => {
    const parent = new THREE.Group();
    const effect = new HintArrowEffect(parent);
    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100);
    camera.position.set(5, 4, 6);
    camera.lookAt(0, 0, 0);

    try {
      expect(effect.getCurrentMove()).toBeNull();
      expect(effect.isActive()).toBe(false);
      expect(effect.update(0.016)).toBe(false);

      const root = parent.getObjectByName("hint-arrow-root")!;
      const faceGroup = parent.getObjectByName("hint-arrow-face")!;
      const rimGroup = parent.getObjectByName("hint-arrow-rim")!;
      expect(root.visible).toBe(false);

      // Front/right outer face facing camera -> face-mounted arrow
      effect.setMove("R");
      effect.updateCamera(camera);
      expect(effect.getCurrentMove()).toBe("R");
      expect(effect.isActive()).toBe(true);
      expect(root.visible).toBe(true);
      expect(faceGroup.visible).toBe(true);
      expect(rimGroup.visible).toBe(false);
      expect(effect.update(0.016, camera)).toBe(true);

      // Ensure outline meshes render strictly before bright core meshes
      const outlineOrders: number[] = [];
      const coreOrders: number[] = [];
      faceGroup.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mat = obj.material as THREE.MeshBasicMaterial;
        if (mat.color.getHex() === 0x0f1117) outlineOrders.push(obj.renderOrder);
        else coreOrders.push(obj.renderOrder);
      });
      expect(outlineOrders.length).toBeGreaterThan(0);
      expect(coreOrders.length).toBeGreaterThan(0);
      expect(Math.max(...outlineOrders)).toBeLessThan(Math.min(...coreOrders));

      // Bottom face facing away from camera -> camera-facing outer-rim arrow
      effect.setMove("D2");
      effect.updateCamera(camera);
      expect(effect.getCurrentMove()).toBe("D2");
      expect(faceGroup.visible).toBe(false);
      expect(rimGroup.visible).toBe(true);

      // Middle slice -> always camera-facing outer-rim arrow
      effect.setMove("M'");
      effect.updateCamera(camera);
      expect(effect.getCurrentMove()).toBe("M'");
      expect(faceGroup.visible).toBe(false);
      expect(rimGroup.visible).toBe(true);

      effect.setMove(null);
      expect(effect.getCurrentMove()).toBeNull();
      expect(effect.isActive()).toBe(false);
      expect(root.visible).toBe(false);
      expect(effect.update(0.016)).toBe(false);
    } finally {
      effect.dispose();
    }

    expect(parent.getObjectByName("hint-arrow-root")).toBeUndefined();
  });
});
