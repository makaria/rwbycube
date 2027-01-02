import type { SolverWorkerRequest } from "./solverProtocol.ts";
import { handleSolverRequest } from "./solverWorkerHandler.ts";

export type {
  SerializedCubie,
  SolverWorkerRequest,
  SolverWorkerResponse,
} from "./solverProtocol.ts";

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  self.postMessage(handleSolverRequest(event.data));
};
