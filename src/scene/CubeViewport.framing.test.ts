import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  MAX_CAMERA_ZOOM_RATIO,
  MIN_CAMERA_ZOOM_RATIO,
  computeDrawingBufferSize,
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

    const shortDesktop = computeIdealCameraDistance(1280, 577);
    const tallDesktop = computeIdealCameraDistance(1280, 740);
    expect(shortDesktop).toBeGreaterThan(tallDesktop);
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

  it("uses exact devicePixelContentBoxSize integers at fractional DPR", () => {
    expect(
      computeDrawingBufferSize(1001, 701, 1.25, { inlineSize: 1251, blockSize: 876 }),
    ).toEqual({
      cssWidth: 1001,
      cssHeight: 701,
      bufferWidth: 1251,
      bufferHeight: 876,
    });

    expect(
      computeDrawingBufferSize(501, 333, 1.5, { inlineSize: 752, blockSize: 500 }),
    ).toEqual({
      cssWidth: 501,
      cssHeight: 333,
      bufferWidth: 752,
      bufferHeight: 500,
    });
  });

  it("caps effective DPR at 2 with and without devicePixelBox", () => {
    expect(
      computeDrawingBufferSize(375, 812, 3, { inlineSize: 1125, blockSize: 2436 }),
    ).toEqual({
      cssWidth: 375,
      cssHeight: 812,
      bufferWidth: 750,
      bufferHeight: 1624,
    });

    expect(computeDrawingBufferSize(375, 812, 3)).toEqual({
      cssWidth: 375,
      cssHeight: 812,
      bufferWidth: 750,
      bufferHeight: 1624,
    });
  });

  it("falls back cleanly without devicePixelBox and clamps invalid dimensions", () => {
    expect(computeDrawingBufferSize(0, -10, 0, null)).toEqual({
      cssWidth: 1,
      cssHeight: 1,
      bufferWidth: 1,
      bufferHeight: 1,
    });

    expect(computeDrawingBufferSize(400.4, 299.6, Number.NaN, undefined)).toEqual({
      cssWidth: 400,
      cssHeight: 300,
      bufferWidth: 400,
      bufferHeight: 300,
    });
  });
});
