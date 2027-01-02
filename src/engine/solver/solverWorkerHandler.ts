import { solveCube, warmUpSolver } from "./index.ts";
import {
  deserializeCubeState,
  type SolverWorkerRequest,
  type SolverWorkerResponse,
} from "./solverProtocol.ts";

/**
 * Pure request handler shared by `solver.worker.ts` and in-process tests.
 * Delegates directly to `solveCube()` so worker and fallback paths stay identical.
 */
export function handleSolverRequest(msg: SolverWorkerRequest): SolverWorkerResponse {
  if (msg.type === "WARMUP") {
    warmUpSolver();
    return { type: "WARMED_UP" };
  }

  try {
    const state = deserializeCubeState(msg.cubies);
    const result = solveCube(state, msg.options);
    return {
      type: "RESULT",
      requestId: msg.requestId,
      result,
    };
  } catch (err) {
    return {
      type: "ERROR",
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
