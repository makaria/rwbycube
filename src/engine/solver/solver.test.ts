import { describe, expect, it } from "vitest";
import {
  OUTER_MOVES,
  applyMove,
  applyMoves,
  createSolvedCube,
  generateScramble,
  isSolved,
  type Move,
} from "../index.ts";
import {
  SOLVED_FACELETS,
  cubeStateToFacelets,
  getBestNextMove,
  solveCube,
} from "./index.ts";

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("Kociemba Two-Phase solver", () => {
  it("maps a solved cube to the canonical 54-char facelet string", () => {
    expect(cubeStateToFacelets(createSolvedCube())).toBe(SOLVED_FACELETS);
  });

  it("returns empty solution and null next move for an already solved cube", () => {
    const solved = createSolvedCube();
    expect(solveCube(solved).moves).toEqual([]);
    expect(getBestNextMove(solved)).toBeNull();
  });

  it("solves single outer moves cleanly", () => {
    const moves: readonly Move[] = ["R", "U'", "F2", "L", "D", "B'"];
    for (const move of moves) {
      const scrambled = applyMove(createSolvedCube(), move);
      const result = solveCube(scrambled);
      expect(result.moves.length).toBeGreaterThanOrEqual(1);
      expect(result.moves.length).toBeLessThanOrEqual(2);
      expect(isSolved(applyMoves(scrambled, result.moves), "color")).toBe(true);

      const bestNext = getBestNextMove(scrambled);
      expect(bestNext).not.toBeNull();
      expect(isSolved(applyMove(scrambled, bestNext!), "color")).toBe(true);
    }
  });

  it("solves 5 independent 20-move scrambles within 22 moves", () => {
    const rng = createSeededRng(20261227);
    for (let i = 0; i < 5; i++) {
      const scramble = generateScramble(20, rng);
      const scrambled = applyMoves(createSolvedCube(), scramble);
      const result = solveCube(scrambled, { maxLength: 22, timeoutMs: 2000 });

      expect(result.moves.length).toBeGreaterThan(0);
      expect(result.moves.length).toBeLessThanOrEqual(22);
      expect(isSolved(applyMoves(scrambled, result.moves), "color")).toBe(true);

      const bestNext = getBestNextMove(scrambled);
      expect(bestNext).not.toBeNull();
      expect(OUTER_MOVES).toContain(bestNext);
    }
  });

  it("solves states containing middle-slice moves via center normalization", () => {
    const scramble: readonly Move[] = ["M", "E'", "S2", "R", "U", "F'"];
    const scrambled = applyMoves(createSolvedCube(), scramble);
    const result = solveCube(scrambled);

    expect(isSolved(applyMoves(scrambled, result.moves), "color")).toBe(true);
  });
});
