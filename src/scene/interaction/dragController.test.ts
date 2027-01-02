import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { createSolvedCube, type Move } from "../../engine/index.ts";
import { RWBY_DEFAULT_THEME } from "../../themes/index.ts";
import { CubeAppearance } from "../cube/cubeAppearance.ts";
import { SliceAnimator } from "../sliceAnimator.ts";
import { CubeDragController, type PointerSurface } from "./dragController.ts";

function createFakeSurface(width = 800, height = 600) {
  const listeners = new Map<string, EventListenerOrEventListenerObject[]>();
  const captured = new Set<number>();
  const surface: PointerSurface = {
    style: { cursor: "grab" },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((l) => l !== listener),
      );
    },
    setPointerCapture: (id) => {
      captured.add(id);
    },
    hasPointerCapture: (id) => captured.has(id),
    releasePointerCapture: (id) => {
      captured.delete(id);
    },
  };

  function emit(
    type: string,
    init: { pointerId?: number; clientX: number; clientY: number; pointerType?: string; button?: number },
  ) {
    const event = {
      pointerId: init.pointerId ?? 1,
      clientX: init.clientX,
      clientY: init.clientY,
      pointerType: init.pointerType ?? "mouse",
      button: init.button ?? 0,
    } as PointerEvent;
    for (const listener of listeners.get(type) ?? []) {
      if (typeof listener === "function") listener(event);
      else listener.handleEvent(event);
    }
  }

  return { surface, emit };
}

function setupRig() {
  const width = 800;
  const height = 600;
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
  camera.position.set(0, 0, 8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const scene = new THREE.Scene();
  const appearance = new CubeAppearance({
    state: createSolvedCube(),
    theme: RWBY_DEFAULT_THEME,
    lightingMode: "studio",
    maxAnisotropy: 1,
    onVisualChange: vi.fn(),
  });
  scene.add(appearance.rig.cubeGroup);

  const commits: Array<Move | null> = [];
  const animator = new SliceAnimator(appearance.rig, createSolvedCube(), (_s, move) => {
    commits.push(move);
  });
  scene.updateMatrixWorld(true);

  let currentTime = 0;
  const onCameraEnabledChange = vi.fn();
  const onDetentCross = vi.fn();
  const { surface, emit } = createFakeSurface(width, height);
  const controller = new CubeDragController({
    domElement: surface,
    camera,
    cubeRig: appearance.rig,
    sliceAnimator: animator,
    onCameraEnabledChange,
    requestRender: vi.fn(),
    onDetentCross,
    getHoverHalfExtent: () => appearance.getHoverHalfExtent(),
    now: () => currentTime,
  });

  function advanceTime(ms: number) {
    currentTime += ms;
  }

  function finishAnimation() {
    for (let i = 0; i < 40; i++) {
      animator.update(0.05);
    }
  }

  return {
    controller,
    animator,
    appearance,
    commits,
    onCameraEnabledChange,
    onDetentCross,
    emit,
    advanceTime,
    finishAnimation,
    cleanup: () => {
      controller.dispose();
      animator.dispose();
      appearance.dispose();
    },
  };
}

describe("scene/CubeDragController (Node end-to-end)", () => {
  it("commits a quarter turn on drag past threshold and snaps back on short drag", () => {
    const rig = setupRig();
    try {
      // Short drag near cube center -> snaps back (no move committed)
      rig.emit("pointerdown", { clientX: 400, clientY: 300 });
      expect(rig.onCameraEnabledChange).toHaveBeenLastCalledWith(false);
      rig.advanceTime(20);
      rig.emit("pointermove", { clientX: 420, clientY: 300 });
      rig.advanceTime(50); // stale so no flick velocity
      rig.emit("pointerup", { clientX: 420, clientY: 300 });
      rig.finishAnimation();
      expect(rig.commits).toEqual([]);
      expect(rig.onCameraEnabledChange).toHaveBeenLastCalledWith(true);

      // Long drag across center horizontal band -> commits quarter turn
      rig.emit("pointerdown", { clientX: 400, clientY: 300 });
      rig.advanceTime(16);
      rig.emit("pointermove", { clientX: 460, clientY: 300 });
      rig.advanceTime(16);
      rig.emit("pointermove", { clientX: 520, clientY: 300 });
      rig.emit("pointerup", { clientX: 520, clientY: 300 });
      rig.finishAnimation();
      expect(rig.commits).toHaveLength(1);
      expect(rig.onDetentCross).not.toHaveBeenCalled(); // mouse does not fire touch detent
    } finally {
      rig.cleanup();
    }
  });

  it("fires touch detent haptic once on commit cross and cancels cleanly on multi-touch", () => {
    const rig = setupRig();
    try {
      // Multi-touch second finger aborts drag and re-enables camera
      rig.emit("pointerdown", { pointerId: 1, pointerType: "touch", clientX: 400, clientY: 300 });
      rig.advanceTime(16);
      rig.emit("pointermove", { pointerId: 1, pointerType: "touch", clientX: 480, clientY: 300 });
      expect(rig.onDetentCross).toHaveBeenCalledTimes(1);

      rig.emit("pointerdown", { pointerId: 2, pointerType: "touch", clientX: 200, clientY: 200 });
      expect(rig.onCameraEnabledChange).toHaveBeenLastCalledWith(true);
      rig.finishAnimation();
      expect(rig.commits).toEqual([]);
    } finally {
      rig.cleanup();
    }
  });

  it("does not flush an active animation when pointerdown misses the cube mesh", () => {
    const rig = setupRig();
    try {
      rig.animator.enqueueMove("R", 0.3);
      expect(rig.animator.isAnimating()).toBe(true);

      // Far outside the cube -> must NOT flush active turn
      rig.emit("pointerdown", { clientX: 10, clientY: 10 });
      expect(rig.animator.isAnimating()).toBe(true);
      expect(rig.commits).toEqual([]);
    } finally {
      rig.cleanup();
    }
  });

  it("cancels an active drag and re-enables camera when disposed mid-drag", () => {
    const rig = setupRig();
    rig.emit("pointerdown", { clientX: 400, clientY: 300 });
    rig.advanceTime(16);
    rig.emit("pointermove", { clientX: 460, clientY: 300 });
    rig.controller.dispose();
    expect(rig.onCameraEnabledChange).toHaveBeenLastCalledWith(true);
    rig.animator.dispose();
    rig.appearance.dispose();
  });
});
