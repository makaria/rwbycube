import type { CubeState } from "../types.ts";
import type { SolveOptions, SolveResult } from "./kociemba.ts";
import {
  SolverCancelledError,
  serializeCubies,
  type SolverWorkerRequest,
  type SolverWorkerResponse,
} from "./solverProtocol.ts";

export { SolverCancelledError, isSolverCancelledError } from "./solverProtocol.ts";

export interface SolverWorkerLike {
  onmessage: ((event: MessageEvent<SolverWorkerResponse>) => void) | null;
  onerror: ((ev: ErrorEvent) => unknown) | null;
  postMessage: (message: SolverWorkerRequest) => void;
  terminate: () => void;
}

export interface SolverClientDeps {
  createWorker?: () => SolverWorkerLike | null;
  solveSync?: (state: CubeState, options?: SolveOptions) => SolveResult;
}

function defaultCreateWorker(): SolverWorkerLike | null {
  if (typeof Worker === "undefined") return null;
  return new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
}

/**
 * Persistent Web Worker client for the Kociemba + Supercube solver.
 * Keeps one Worker alive so pruning tables stay cached in RAM across hints,
 * ignores stale replies via `requestId`, rejects cancellations with `SolverCancelledError`,
 * and lazily falls back only if Workers are unavailable.
 */
export class SolverClient {
  private readonly createWorker: () => SolverWorkerLike | null;
  private readonly customSolveSync?: (state: CubeState, options?: SolveOptions) => SolveResult;

  private worker: SolverWorkerLike | null = null;
  private workerFailed = false;
  private disposed = false;
  private nextRequestId = 0;
  private activeRequest: {
    id: number;
    state: CubeState;
    options?: SolveOptions;
    resolve: (result: SolveResult) => void;
    reject: (error: Error) => void;
  } | null = null;

  constructor(deps?: SolverClientDeps) {
    this.createWorker = deps?.createWorker ?? defaultCreateWorker;
    this.customSolveSync = deps?.solveSync;
  }

  private async runFallback(
    requestId: number,
    state: CubeState,
    options?: SolveOptions,
  ): Promise<void> {
    try {
      let result: SolveResult;
      if (this.customSolveSync) {
        result = this.customSolveSync(state, options);
      } else {
        const { solveCube } = await import("./index.ts");
        if (this.disposed || this.activeRequest?.id !== requestId) {
          return;
        }
        result = solveCube(state, options);
      }

      if (this.disposed || this.activeRequest?.id !== requestId) {
        return;
      }
      const pending = this.activeRequest;
      this.activeRequest = null;
      pending.resolve(result);
    } catch (err) {
      if (this.disposed || this.activeRequest?.id !== requestId) {
        return;
      }
      const pending = this.activeRequest;
      this.activeRequest = null;
      pending.reject(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private ensureWorker(): SolverWorkerLike | null {
    if (this.disposed || this.workerFailed) return null;
    if (this.worker) return this.worker;

    try {
      const worker = this.createWorker();
      if (!worker) {
        this.workerFailed = true;
        return null;
      }

      worker.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
        const data = event.data;
        if (data.type === "WARMED_UP") return;
        const pending = this.activeRequest;
        if (!pending || data.requestId !== pending.id) return;

        this.activeRequest = null;
        if (data.type === "RESULT") {
          pending.resolve(data.result);
        } else {
          pending.reject(new Error(data.message));
        }
      };

      worker.onerror = () => {
        this.workerFailed = true;
        if (this.worker) {
          this.worker.onmessage = null;
          this.worker.onerror = null;
          this.worker.terminate();
          this.worker = null;
        }
        const pending = this.activeRequest;
        if (pending) {
          void this.runFallback(pending.id, pending.state, pending.options);
        }
      };

      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  warmUp(): void {
    const worker = this.ensureWorker();
    if (worker) {
      worker.postMessage({ type: "WARMUP" });
    }
  }

  cancel(): void {
    if (this.activeRequest) {
      const pending = this.activeRequest;
      this.activeRequest = null;
      pending.reject(new SolverCancelledError());
    }
  }

  solve(state: CubeState, options?: SolveOptions): Promise<SolveResult> {
    if (this.disposed) {
      return Promise.reject(new SolverCancelledError("SolverClient disposed"));
    }

    this.cancel();
    const requestId = ++this.nextRequestId;
    const worker = this.ensureWorker();

    if (!worker) {
      return new Promise<SolveResult>((resolve, reject) => {
        this.activeRequest = { id: requestId, state, options, resolve, reject };
        void this.runFallback(requestId, state, options);
      });
    }

    return new Promise<SolveResult>((resolve, reject) => {
      this.activeRequest = { id: requestId, state, options, resolve, reject };
      worker.postMessage({
        type: "SOLVE",
        requestId,
        cubies: serializeCubies(state),
        options,
      });
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
  }
}
