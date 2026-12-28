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
});
