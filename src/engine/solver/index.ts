import type { CubeState, Move } from "../types.ts";
import { SOLVED_FACELETS, cubeStateToFacelets } from "./facelets.ts";
import {
  faceletsToCubieCube,
  solveCubieState,
  warmUpKociemba,
  type SolveOptions,
  type SolveResult,
} from "./kociemba.ts";
import { appendSupercubeCenterMoves } from "./supercube.ts";

export { SOLVED_FACELETS, cubeStateToFacelets } from "./facelets.ts";
export type { SolveOptions, SolveResult } from "./kociemba.ts";
export {
  appendSupercubeCenterMoves,
  getCenterTwists,
  simplifyMoves,
  solveSupercubeCenters,
  type CenterTwistCount,
} from "./supercube.ts";

/**
 * Pre-builds Kociemba move and pruning tables so interactive hints return instantaneously.
 */
export function warmUpSolver(): void {
  warmUpKociemba();
}

/**
 * Computes a near-optimal (<= 22 outer moves) solution from any reachable `CubeState`.
 * When `options.solveCheckMode === "picture"`, appends Supercube center-orientation moves.
 */
export function solveCube(state: CubeState, options?: SolveOptions): SolveResult {
  const facelets = cubeStateToFacelets(state);
  const cubie = faceletsToCubieCube(facelets);
  const result = solveCubieState(cubie, options);
  if (options?.solveCheckMode === "picture") {
    return {
      ...result,
      moves: appendSupercubeCenterMoves(state, result.moves),
    };
  }
  return result;
}

/**
 * Returns the recommended next outer move toward solving `state`, or `null` if already solved.
 */
export function getBestNextMove(state: CubeState, options?: SolveOptions): Move | null {
  const { moves } = solveCube(state, options);
  return moves[0] ?? null;
}
