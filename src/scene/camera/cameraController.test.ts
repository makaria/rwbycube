import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CubeCameraRig,
  type CameraControlsFactory,
  type CameraControlsLike,
} from "./cameraController.ts";

function makeStubControls() {
  const listeners = new Map<"start" | "change", Set<() => void>>();
  const controls: CameraControlsLike & { emit: (type: "start" | "change") => void } = {
    enabled: true,
    minDistance: 1,
    maxDistance: 20,
    target: new THREE.Vector3(),
    update: vi.fn(),
    dispose: vi.fn(),
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type) {
      for (const listener of listeners.get(type) ?? []) listener();
    },
  };
  return controls;
}

describe("scene/CubeCameraRig", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("clamps overlay inset view offset, smooths over time, and snaps under reduced motion", () => {
    const orbit = makeStubControls();
    const factory: CameraControlsFactory = {
      createOrbit: () => orbit,
      loadArcball: async () => makeStubControls(),
    };
    const rig = new CubeCameraRig({
      width: 1000,
      height: 800,
      domElement: {} as HTMLElement,
      scene: new THREE.Scene(),
      mode: "orbit",
      onChange: vi.fn(),
      controlsFactory: factory,
    });

    // Huge inset clamps offsetX to width * 0.28 = 280
    rig.setOverlayInset(1000);
    expect(rig.isAnimating()).toBe(true);
    for (let i = 0; i < 60; i++) {
      rig.update(0.05);
    }
    expect(rig.camera.view?.enabled).toBe(true);
    expect(rig.camera.view?.offsetX).toBeCloseTo(280, 1);
    expect(rig.isAnimating()).toBe(false);

    // Clearing inset restores null/disabled view offset
    rig.setOverlayInset(0);
    for (let i = 0; i < 60; i++) {
      rig.update(0.05);
    }
    expect(rig.camera.view?.enabled).toBeFalsy();

    // Reduced motion snaps immediately in one call
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    rig.setOverlayInset(400);
    expect(rig.isAnimating()).toBe(false);
    expect(rig.camera.view?.offsetX).toBeCloseTo(200, 1);

    rig.dispose();
  });

  it("cancels reset-view tween on controls start and preserves user zoom ratio across resize", () => {
    const orbit = makeStubControls();
    const factory: CameraControlsFactory = {
      createOrbit: () => orbit,
      loadArcball: async () => makeStubControls(),
    };
    const rig = new CubeCameraRig({
      width: 1280,
      height: 720,
      domElement: {} as HTMLElement,
      scene: new THREE.Scene(),
      mode: "orbit",
      onChange: vi.fn(),
      controlsFactory: factory,
    });

    const initialDist = rig.camera.position.length();
    rig.camera.position.setLength(initialDist * 0.8);
    rig.resize(375, 812);
    expect(rig.camera.position.length()).toBeGreaterThan(initialDist * 0.8);

    rig.resetView();
    expect(rig.isAnimating()).toBe(true);
    orbit.emit("start");
    expect(rig.isAnimating()).toBe(false);

    rig.dispose();
  });

  it("preserves enabled=false across async Arcball load and disposes stale loads", async () => {
    const orbit = makeStubControls();
    const resolvers: Array<(c: CameraControlsLike) => void> = [];
    const factory: CameraControlsFactory = {
      createOrbit: () => orbit,
      loadArcball: () =>
        new Promise<CameraControlsLike>((resolve) => {
          resolvers.push(resolve);
        }),
    };

    const rig = new CubeCameraRig({
      width: 800,
      height: 600,
      domElement: {} as HTMLElement,
      scene: new THREE.Scene(),
      mode: "free-tumble",
      onChange: vi.fn(),
      controlsFactory: factory,
    });

    // User starts dragging before Arcball finishes loading -> enabled must stay false
    rig.setEnabled(false);
    const arcball = makeStubControls();
    resolvers[0]?.(arcball);
    await Promise.resolve();
    expect(arcball.enabled).toBe(false);

    // Switching back to orbit before a second Arcball load resolves disposes the stale one
    rig.setMode("orbit");
    rig.setMode("free-tumble");
    rig.setMode("orbit");
    const staleArcball = makeStubControls();
    resolvers[1]?.(staleArcball);
    await Promise.resolve();
    expect(staleArcball.dispose).toHaveBeenCalledTimes(1);

    rig.dispose();
  });
});
