import { describe, expect, it } from "vitest";
import { ALL_MOVES, applyMoves, createSolvedCube, generateScramble, isSolved } from "../index.ts";
import { getCenterTwists, simplifyMoves, solveCube, solveSupercubeCenters } from "./index.ts";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("engine/solver/supercube", () => {
  it("solves random outer-move scrambles to picture-solved (upright centers) within bounded length", () => {
    const rng = mulberry32(2026);
    for (let i = 0; i < 15; i++) {
      const scramble = generateScramble(20, rng);
      const scrambled = applyMoves(createSolvedCube(), scramble);
      const colorResult = solveCube(scrambled, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode: "color",
      });
      const afterColor = applyMoves(scrambled, colorResult.moves);
      const centerMoves = solveSupercubeCenters(afterColor);
      expect(centerMoves.length).toBeLessThanOrEqual(38);

      const result = solveCube(scrambled, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode: "picture",
      });
      const solved = applyMoves(scrambled, result.moves);
      expect(isSolved(solved, "color")).toBe(true);
      expect(isSolved(solved, "picture")).toBe(true);
      expect(result.moves.length).toBeLessThanOrEqual(60);
    }
  });

  it("solves the reported 20-move scramble in <= 45 moves in picture mode", () => {
    const scramble = [
      "R", "L", "B'", "L'", "D2", "U2", "F'", "R2", "B", "U2",
      "R2", "U'", "F'", "D'", "U", "B'", "F2", "L", "R2", "B'",
    ] as const;
    const scrambled = applyMoves(createSolvedCube(), scramble);
    const result = solveCube(scrambled, {
      maxLength: 22,
      timeoutMs: 2000,
      solveCheckMode: "picture",
    });
    const solved = applyMoves(scrambled, result.moves);
    expect(isSolved(solved, "color")).toBe(true);
    expect(isSolved(solved, "picture")).toBe(true);
    expect(result.moves.length).toBeLessThanOrEqual(45);
  });

  it("solves middle-slice (M/E/S) scrambles to picture-solved", () => {
    const state = applyMoves(createSolvedCube(), ["M", "U", "E", "R'", "S", "F2", "M'", "D"]);
    const result = solveCube(state, { solveCheckMode: "picture" });
    const solved = applyMoves(state, result.moves);
    expect(isSolved(solved, "picture")).toBe(true);
  });

  it("fixes already color-solved cubes with 180° or paired ±90° center twists", () => {
    // 1x 180° center on U
    const u180 = applyMoves(createSolvedCube(), [
      "R", "L", "U2", "R'", "L'", "U", "R", "L", "U2", "R'", "L'", "U",
    ]);
    expect(isSolved(u180, "color")).toBe(true);
    expect(isSolved(u180, "picture")).toBe(false);
    expect(getCenterTwists(u180).U).toBe(2);

    const fixU180 = solveSupercubeCenters(u180);
    expect(isSolved(applyMoves(u180, fixU180), "picture")).toBe(true);
    expect(fixU180.length).toBe(12);

    // Opposite U/D +-90° centers (forces D-R pairing + U-R pairing)
    const ud90 = applyMoves(createSolvedCube(), [
      "M'", "E", "M", "U", "M'", "E'", "M", "U'",
      "M", "E", "M'", "D", "M", "E'", "M'", "D'",
    ]);
    expect(isSolved(ud90, "color")).toBe(true);
    expect(isSolved(ud90, "picture")).toBe(false);

    const fixUD = solveSupercubeCenters(ud90);
    expect(isSolved(applyMoves(ud90, fixUD), "picture")).toBe(true);
    expect(fixUD.length).toBeLessThanOrEqual(16);
  });

  it("simplifyMoves cancels same-axis runs and preserves resulting CubeState", () => {
    expect(simplifyMoves(["U", "D", "U'"])).toEqual(["D"]);
    expect(simplifyMoves(["M", "R", "M'"])).toEqual(["R"]);
    expect(simplifyMoves(["R", "U", "U'", "R'"])).toEqual([]);

    const rng = mulberry32(99);
    for (let i = 0; i < 20; i++) {
      const seq = Array.from({ length: 40 }, () => ALL_MOVES[Math.floor(rng() * ALL_MOVES.length)]);
      const simplified = simplifyMoves(seq);
      expect(simplified.length).toBeLessThanOrEqual(seq.length);
      const a = applyMoves(createSolvedCube(), seq);
      const b = applyMoves(createSolvedCube(), simplified);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});
