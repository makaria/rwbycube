import { RotationMatrix3, type RotationMatrixTuple } from "../rotationMatrix.ts";
import type { CubeState, GridVector3 } from "../types.ts";
import {
  faceletsToCubieCube,
  solveCubieState,
  warmUpKociemba,
  type SolveOptions,
  type SolveResult,
} from "./kociemba.ts";
import { appendSupercubeCenterMoves } from "./supercube.ts";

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
      readonly facelets: string;
      readonly cubies?: readonly SerializedCubie[];
      readonly options?: SolveOptions;
    };

export type SolverWorkerResponse =
  | { readonly type: "WARMED_UP" }
  | { readonly type: "RESULT"; readonly requestId: number; readonly result: SolveResult }
  | { readonly type: "ERROR"; readonly requestId: number; readonly message: string };

function deserializeCubeState(cubies: readonly SerializedCubie[]): CubeState {
  return {
    cubies: cubies.map((c) => ({
      id: c.id,
      home: c.home,
      pos: c.pos,
      orientation: new RotationMatrix3(c.mat),
    })),
  };
}

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "WARMUP") {
    warmUpKociemba();
    const response: SolverWorkerResponse = { type: "WARMED_UP" };
    self.postMessage(response);
    return;
  }

  if (msg.type === "SOLVE") {
    try {
      const cubie = faceletsToCubieCube(msg.facelets);
      let result = solveCubieState(cubie, msg.options);
      if (msg.options?.solveCheckMode === "picture" && msg.cubies) {
        const state = deserializeCubeState(msg.cubies);
        result = {
          ...result,
          moves: appendSupercubeCenterMoves(state, result.moves),
        };
      }
      const response: SolverWorkerResponse = {
        type: "RESULT",
        requestId: msg.requestId,
        result,
      };
      self.postMessage(response);
    } catch (err) {
      const response: SolverWorkerResponse = {
        type: "ERROR",
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(response);
    }
  }
};
