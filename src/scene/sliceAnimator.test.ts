import { describe, expect, it, vi } from "vitest";
import { applyMoves, createSolvedCube, isSolved } from "../engine/index.ts";
import { RWBY_DEFAULT_THEME } from "../themes/index.ts";
import { createCubeMeshRig } from "./cube/cubeGeometry.ts";
import { CubeMaterialBank } from "./cube/cubeMaterials.ts";
import { SliceAnimator } from "./sliceAnimator.ts";

describe("scene/SliceAnimator", () => {
  it("smoothly aligns rotated centers without firing onCommit", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const u180State = applyMoves(createSolvedCube(), [
      "R", "L", "U2", "R'", "L'", "U", "R", "L", "U2", "R'", "L'", "U",
    ]);
    const rig = createCubeMeshRig(u180State, materials);
    const onCommit = vi.fn();
    const animator = new SliceAnimator(rig, u180State, onCommit);

    try {
      expect(isSolved(animator.getState(), "color")).toBe(true);
      expect(isSolved(animator.getState(), "picture")).toBe(false);

      expect(animator.alignCentersSmoothly(0.2)).toBe(true);
      expect(animator.isAnimating()).toBe(true);

      for (let i = 0; i < 6; i++) {
        animator.update(0.05);
      }

      expect(animator.isAnimating()).toBe(false);
      expect(isSolved(animator.getState(), "picture")).toBe(true);
      expect(onCommit).not.toHaveBeenCalled();
    } finally {
      animator.dispose();
      rig.dispose();
      materials.dispose();
    }
  });

  it("propagates move intent and batch counts through queued turn commits", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const rig = createCubeMeshRig(createSolvedCube(), materials);
    const commits: Array<{ move: string; intent: string; remaining?: number; total?: number }> = [];
    const animator = new SliceAnimator(rig, createSolvedCube(), (_st, move, meta) => {
      commits.push({
        move,
        intent: meta.intent,
        remaining: meta.batchRemaining,
        total: meta.batchTotal,
      });
    });

    try {
      animator.enqueueMove("U", 0, { source: "program", intent: "silent" });
      animator.update(0.016);
      animator.enqueueMoves(["R", "F"], 0, { source: "program", intent: "autosolve" });
      animator.update(0.016);
      animator.update(0.016);

      expect(commits).toEqual([
        { move: "U", intent: "silent", remaining: undefined, total: undefined },
        { move: "R", intent: "autosolve", remaining: 1, total: 2 },
        { move: "F", intent: "autosolve", remaining: 0, total: 2 },
      ]);
    } finally {
      animator.dispose();
      rig.dispose();
      materials.dispose();
    }
  });

  it("converges drag release via critically damped spring while keeping cubeGroup steady at identity", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const rig = createCubeMeshRig(createSolvedCube(), materials);
    const commits: Array<{ move: string; intensity?: number }> = [];
    const animator = new SliceAnimator(rig, createSolvedCube(), (_st, move, meta) => {
      commits.push({ move, intensity: meta.intensity });
    });

    try {
      expect(animator.beginDrag("x", 1)).toBe(true);
      animator.setDragAngle(-0.55);
      animator.finishDrag(-1, "R", 48, -9.5);

      const identity = rig.cubeGroup.quaternion.clone().identity();
      for (let i = 0; i < 60; i++) {
        animator.update(0.016);
        // Cube body stays rock-steady with zero recoil/shake.
        expect(rig.cubeGroup.quaternion.angleTo(identity)).toBeLessThan(1e-6);
      }

      expect(commits).toHaveLength(1);
      expect(commits[0].move).toBe("R");
      expect(commits[0].intensity).toBeGreaterThan(0.8);
      expect(animator.isAnimating()).toBe(false);
    } finally {
      animator.dispose();
      rig.dispose();
      materials.dispose();
    }
  });

  it("flushes an in-flight drag snap immediately so chained flicks start with zero lockout", () => {
    const materials = new CubeMaterialBank(RWBY_DEFAULT_THEME);
    const rig = createCubeMeshRig(createSolvedCube(), materials);
    const commits: string[] = [];
    const animator = new SliceAnimator(rig, createSolvedCube(), (_st, move) => {
      commits.push(move);
    });

    try {
      expect(animator.beginDrag("y", 1)).toBe(true);
      const highlight = rig.cubeGroup.getObjectByName("active-slice-highlight");
      expect(highlight).toBeDefined();
      expect(highlight!.visible).toBe(true);
      animator.setDragAngle(-0.5);
      animator.finishDrag(-1, "U", 35, -8);
      expect(highlight!.visible).toBe(false);
      expect(animator.isAnimating()).toBe(true);
      expect(animator.hasQueuedTurns()).toBe(false);

      expect(animator.flushActiveTurn()).toBe(true);
      expect(commits).toEqual(["U"]);
      expect(animator.isAnimating()).toBe(false);
      expect(animator.beginDrag("x", 1)).toBe(true);
    } finally {
      animator.dispose();
      rig.dispose();
      materials.dispose();
    }
  });
});
