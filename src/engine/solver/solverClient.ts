import type { CubeState } from "../types.ts";
import { cubeStateToFacelets } from "./facelets.ts";
import { solveCube, type SolveOptions, type SolveResult } from "./index.ts";
import type { SolverWorkerRequest, SolverWorkerResponse } from "./solver.worker.ts";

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
 * Persistent Web Worker client for the Kociemba Two-Phase solver.
 * Keeps one Worker alive so pruning tables stay cached in RAM across hints,
 * ignores stale replies via `requestId`, and falls back synchronously if Workers are unavailable.
 */
export class SolverClient {
  private readonly createWorker: () => SolverWorkerLike | null;
  private readonly solveSync: (state: CubeState, options?: SolveOptions) => SolveResult;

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
    this.solveSync = deps?.solveSync ?? solveCube;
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
          this.activeRequest = null;
          try {
            pending.resolve(this.solveSync(pending.state, pending.options));
          } catch (err) {
            pending.reject(err instanceof Error ? err : new Error(String(err)));
          }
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
      pending.reject(new Error("SOLVE_CANCELLED"));
    }
  }

  solve(state: CubeState, options?: SolveOptions): Promise<SolveResult> {
    if (this.disposed) {
      return Promise.reject(new Error("SolverClient disposed"));
    }

    this.cancel();
    const requestId = ++this.nextRequestId;
    const worker = this.ensureWorker();

    if (!worker) {
      try {
        return Promise.resolve(this.solveSync(state, options));
      } catch (err) {
        return Promise.reject(err instanceof Error ? err : new Error(String(err)));
      }
    }

    return new Promise<SolveResult>((resolve, reject) => {
      this.activeRequest = { id: requestId, state, options, resolve, reject };
      worker.postMessage({
        type: "SOLVE",
        requestId,
        facelets: cubeStateToFacelets(state),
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
