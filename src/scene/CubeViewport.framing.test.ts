import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  MAX_CAMERA_ZOOM_RATIO,
  MIN_CAMERA_ZOOM_RATIO,
  computeIdealCameraDistance,
  computeRescaledCameraDistance,
} from "./CubeViewport.ts";

describe("scene/CubeViewport framing", () => {
  it("increases ideal distance on portrait mobile and adds clearance on short landscape", () => {
    const desktop = computeIdealCameraDistance(1280, 720);
    const portrait = computeIdealCameraDistance(375, 812);
    const shortLandscape = computeIdealCameraDistance(812, 375);

    expect(portrait).toBeGreaterThan(desktop);
    expect(shortLandscape).toBeGreaterThan(desktop);
  });

  it("preserves relative user zoom across orientation resizes and clamps bounds", () => {
    const desktopIdeal = computeIdealCameraDistance(1280, 720);
    const portraitIdeal = computeIdealCameraDistance(375, 812);

    // User zoomed in to 0.8x on desktop -> stays 0.8x of portrait ideal after resize.
    const zoomedDist = desktopIdeal * 0.8;
    const rescaled = computeRescaledCameraDistance(zoomedDist, desktopIdeal, portraitIdeal);
    expect(rescaled).toBeCloseTo(portraitIdeal * 0.8, 5);

    // Out-of-bounds zoom ratios clamp cleanly to [MIN, MAX].
    expect(computeRescaledCameraDistance(0.1, desktopIdeal, portraitIdeal)).toBeCloseTo(
      portraitIdeal * MIN_CAMERA_ZOOM_RATIO,
      5,
    );
    expect(computeRescaledCameraDistance(999, desktopIdeal, portraitIdeal)).toBeCloseTo(
      portraitIdeal * MAX_CAMERA_ZOOM_RATIO,
      5,
    );
  });

  it("shifts projected origin left when a right-side overlay view offset is applied", () => {
    const cam = new THREE.PerspectiveCamera(38, 1280 / 800, 0.1, 100);
    cam.position.set(0, 0, 8);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const origin = new THREE.Vector3(0, 0, 0).project(cam);
    expect(origin.x).toBeCloseTo(0, 6);

    cam.setViewOffset(1280, 800, 200, 0, 1280, 800);
    const shifted = new THREE.Vector3(0, 0, 0).project(cam);
    expect(shifted.x).toBeLessThan(-0.25);

    cam.clearViewOffset();
    const restored = new THREE.Vector3(0, 0, 0).project(cam);
    expect(restored.x).toBeCloseTo(0, 6);
  });
});
