import { faceletsToCubieCube, solveCubieState, warmUpKociemba, type SolveOptions, type SolveResult } from "./kociemba.ts";

export type SolverWorkerRequest =
  | { readonly type: "WARMUP" }
  | {
      readonly type: "SOLVE";
      readonly requestId: number;
      readonly facelets: string;
      readonly options?: SolveOptions;
    };

export type SolverWorkerResponse =
  | { readonly type: "WARMED_UP" }
  | { readonly type: "RESULT"; readonly requestId: number; readonly result: SolveResult }
  | { readonly type: "ERROR"; readonly requestId: number; readonly message: string };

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
      const result = solveCubieState(cubie, msg.options);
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
