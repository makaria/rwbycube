import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CUBE_FACES } from "../../engine/index.ts";
import { mapViewFaceToCanonical } from "./viewBasis.ts";

function cameraQuatAt(
  pos: [number, number, number],
  up: [number, number, number] = [0, 1, 0],
): THREE.Quaternion {
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.up.set(up[0], up[1], up[2]);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam.quaternion;
}

describe("scene/camera/viewBasis", () => {
  it("maps faces 1:1 from the default front-top-right isometric angle", () => {
    const quat = cameraQuatAt([1, 0.85, 1.15]);
    for (const face of CUBE_FACES) {
      expect(mapViewFaceToCanonical(face, quat)).toBe(face);
    }
  });

  it("maps back view (looking from -Z) to B front and L right", () => {
    const quat = cameraQuatAt([0, 0, -8]);
    expect(mapViewFaceToCanonical("F", quat)).toBe("B");
    expect(mapViewFaceToCanonical("B", quat)).toBe("F");
    expect(mapViewFaceToCanonical("R", quat)).toBe("L");
    expect(mapViewFaceToCanonical("L", quat)).toBe("R");
    expect(mapViewFaceToCanonical("U", quat)).toBe("U");
  });

  it("maps upside-down view (up = -Y) to D up and L right", () => {
    const quat = cameraQuatAt([0, 0, 8], [0, -1, 0]);
    expect(mapViewFaceToCanonical("F", quat)).toBe("F");
    expect(mapViewFaceToCanonical("U", quat)).toBe("D");
    expect(mapViewFaceToCanonical("D", quat)).toBe("U");
    expect(mapViewFaceToCanonical("R", quat)).toBe("L");
    expect(mapViewFaceToCanonical("L", quat)).toBe("R");
  });

  it("maps top-down view (looking from +Y with up = -Z) to U front and B up", () => {
    const quat = cameraQuatAt([0, 8, 0], [0, 0, -1]);
    expect(mapViewFaceToCanonical("F", quat)).toBe("U");
    expect(mapViewFaceToCanonical("B", quat)).toBe("D");
    expect(mapViewFaceToCanonical("U", quat)).toBe("B");
    expect(mapViewFaceToCanonical("D", quat)).toBe("F");
    expect(mapViewFaceToCanonical("R", quat)).toBe("R");
  });
});
