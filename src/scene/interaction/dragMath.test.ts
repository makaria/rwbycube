import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { findMoveForSlice, resolveDragSlice, snapNormalToFace } from "./dragMath.ts";

function makeCamera(pos: [number, number, number]): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

describe("scene/interaction/dragMath", () => {
  it("snaps world normals to the nearest CubeFace", () => {
    expect(snapNormalToFace(new THREE.Vector3(0.95, 0.1, -0.05))).toBe("R");
    expect(snapNormalToFace(new THREE.Vector3(0, -0.99, 0.1))).toBe("D");
  });

  it("resolves dragging F(1,1,1) UP to R and LEFT to U", () => {
    const camera = makeCamera([0, 0, 8]);

    const dragUp = resolveDragSlice({
      cubiePos: [1, 1, 1],
      faceNormal: [0, 0, 1],
      worldHitPoint: new THREE.Vector3(1, 1, 1.48),
      deltaX: 0,
      deltaY: -40,
      camera,
      width: 800,
      height: 800,
    });
    expect(dragUp).not.toBeNull();
    expect(dragUp!.axis).toBe("x");
    expect(dragUp!.layer).toBe(1);
    expect(dragUp!.sign).toBe(-1);
    expect(findMoveForSlice(dragUp!.axis, dragUp!.layer, dragUp!.sign)).toBe("R");

    const dragLeft = resolveDragSlice({
      cubiePos: [1, 1, 1],
      faceNormal: [0, 0, 1],
      worldHitPoint: new THREE.Vector3(1, 1, 1.48),
      deltaX: -40,
      deltaY: 0,
      camera,
      width: 800,
      height: 800,
    });
    expect(dragLeft).not.toBeNull();
    expect(dragLeft!.axis).toBe("y");
    expect(dragLeft!.layer).toBe(1);
    expect(dragLeft!.sign).toBe(-1);
    expect(findMoveForSlice(dragLeft!.axis, dragLeft!.layer, dragLeft!.sign)).toBe("U");
  });

  it("resolves dragging U(1,1,1) toward front (+Z) to R' and middle column to M'", () => {
    const camera = makeCamera([0, 5, 6]);

    const dragDownFront = resolveDragSlice({
      cubiePos: [1, 1, 1],
      faceNormal: [0, 1, 0],
      worldHitPoint: new THREE.Vector3(1, 1.48, 1),
      deltaX: 0,
      deltaY: 40,
      camera,
      width: 800,
      height: 800,
    });
    expect(dragDownFront).not.toBeNull();
    expect(dragDownFront!.axis).toBe("x");
    expect(dragDownFront!.layer).toBe(1);
    expect(dragDownFront!.sign).toBe(1);
    expect(findMoveForSlice(dragDownFront!.axis, dragDownFront!.layer, dragDownFront!.sign)).toBe("R'");

    const dragMidUp = resolveDragSlice({
      cubiePos: [0, 1, 1],
      faceNormal: [0, 0, 1],
      worldHitPoint: new THREE.Vector3(0, 1, 1.48),
      deltaX: 0,
      deltaY: -40,
      camera,
      width: 800,
      height: 800,
    });
    expect(dragMidUp).not.toBeNull();
    expect(dragMidUp!.axis).toBe("x");
    expect(dragMidUp!.layer).toBe(0);
    expect(findMoveForSlice(dragMidUp!.axis, dragMidUp!.layer, dragMidUp!.sign)).toBe("M'");
  });

  it("exposes clamped screen-scaled pxPerRad on DragSliceCandidate", () => {
    const mobileCam = new THREE.PerspectiveCamera(38, 375 / 812, 0.1, 100);
    mobileCam.position.set(0, 0, 14);
    mobileCam.lookAt(0, 0, 0);
    mobileCam.updateMatrixWorld();
    mobileCam.updateProjectionMatrix();

    const desktopCam = new THREE.PerspectiveCamera(38, 1280 / 800, 0.1, 100);
    desktopCam.position.set(0, 0, 8);
    desktopCam.lookAt(0, 0, 0);
    desktopCam.updateMatrixWorld();
    desktopCam.updateProjectionMatrix();

    const mobileDrag = resolveDragSlice({
      cubiePos: [1, 1, 1],
      faceNormal: [0, 0, 1],
      worldHitPoint: new THREE.Vector3(1, 1, 1.48),
      deltaX: 0,
      deltaY: -40,
      camera: mobileCam,
      width: 375,
      height: 812,
    });
    const desktopDrag = resolveDragSlice({
      cubiePos: [1, 1, 1],
      faceNormal: [0, 0, 1],
      worldHitPoint: new THREE.Vector3(1, 1, 1.48),
      deltaX: 0,
      deltaY: -40,
      camera: desktopCam,
      width: 1280,
      height: 800,
    });

    expect(mobileDrag).not.toBeNull();
    expect(desktopDrag).not.toBeNull();
    expect(mobileDrag!.pxPerRad).toBeGreaterThanOrEqual(70);
    expect(mobileDrag!.pxPerRad).toBeLessThanOrEqual(135);
    expect(desktopDrag!.pxPerRad).toBeGreaterThanOrEqual(70);
    expect(desktopDrag!.pxPerRad).toBeLessThanOrEqual(135);
    expect(mobileDrag!.pxPerRad).toBeLessThan(desktopDrag!.pxPerRad);
  });
});
