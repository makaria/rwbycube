import { RotationMatrix3, type RotationMatrixTuple } from "../rotationMatrix.ts";
import type { CubeState, GridVector3 } from "../types.ts";
import type { SolveOptions, SolveResult } from "./kociemba.ts";

export interface SerializedCubie {
  readonly id: string;
  readonly home: GridVector3;
  readonly pos: GridVector3;
  readonly mat: RotationMatrixTuple;
}

export type SolverWorkerRequest =
  | { readonly type: "WARMUP" }
  | {
      readonly type: "SOLVE";
      readonly requestId: number;
      readonly cubies: readonly SerializedCubie[];
      readonly options?: SolveOptions;
    };

export type SolverWorkerResponse =
  | { readonly type: "WARMED_UP" }
  | { readonly type: "RESULT"; readonly requestId: number; readonly result: SolveResult }
  | { readonly type: "ERROR"; readonly requestId: number; readonly message: string };

/**
 * Typed cancellation error rejected by `SolverClient` when a pending solve is
 * superseded, cancelled explicitly, or terminated by `dispose()`.
 */
export class SolverCancelledError extends Error {
  constructor(message = "SOLVE_CANCELLED") {
    super(message);
    this.name = "SolverCancelledError";
  }
}

export function isSolverCancelledError(err: unknown): err is SolverCancelledError {
  return err instanceof SolverCancelledError || (err instanceof Error && err.name === "SolverCancelledError");
}

export function serializeCubies(state: CubeState): SerializedCubie[] {
  return state.cubies.map((c) => ({
    id: c.id,
    home: c.home,
    pos: c.pos,
    mat: c.orientation.toTuple(),
  }));
}

export function deserializeCubeState(cubies: readonly SerializedCubie[]): CubeState {
  return {
    cubies: cubies.map((c) => ({
      id: c.id,
      home: c.home,
      pos: c.pos,
      orientation: new RotationMatrix3(c.mat),
    })),
  };
}
