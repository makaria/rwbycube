import { describe, expect, it, vi } from "vitest";
import { applyMove, applyMoves, createSolvedCube, isSolved } from "../index.ts";
import {
  SolverCancelledError,
  SolverClient,
  isSolverCancelledError,
  type SolverWorkerLike,
} from "./solverClient.ts";
import type { SolverWorkerRequest, SolverWorkerResponse } from "./solverProtocol.ts";
import { handleSolverRequest } from "./solverWorkerHandler.ts";

function createFakeWorker() {
  const posted: SolverWorkerRequest[] = [];
  let terminated = false;
  const worker: SolverWorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (msg) => posted.push(msg),
    terminate: () => {
      terminated = true;
    },
  };
  return {
    worker,
    posted,
    isTerminated: () => terminated,
    emit: (data: SolverWorkerResponse) => {
      worker.onmessage?.({ data } as MessageEvent<SolverWorkerResponse>);
    },
    emitError: () => {
      worker.onerror?.(new Event("error") as ErrorEvent);
    },
  };
}

function createInProcessWorker(): SolverWorkerLike {
  const worker: SolverWorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (msg) => {
      const response = handleSolverRequest(msg);
      queueMicrotask(() => {
        worker.onmessage?.({ data: response } as MessageEvent<SolverWorkerResponse>);
      });
    },
    terminate: () => {
      worker.onmessage = null;
      worker.onerror = null;
    },
  };
  return worker;
}

describe("engine/solver/SolverClient", () => {
  it("reuses one persistent worker, handles solve responses, and ignores stale requestIds", async () => {
    const fake = createFakeWorker();
    const createWorker = vi.fn(() => fake.worker);
    const client = new SolverClient({ createWorker });

    client.warmUp();
    expect(fake.posted[0]).toEqual({ type: "WARMUP" });

    const firstPromise = client.solve(applyMove(createSolvedCube(), "R")).catch((e) => e);
    const secondPromise = client.solve(applyMove(createSolvedCube(), "U"));
    expect(createWorker).toHaveBeenCalledTimes(1);

    // Emit stale response for requestId 1 (should be ignored)
    fake.emit({
      type: "RESULT",
      requestId: 1,
      result: { moves: ["R'"], phase1Length: 1, phase2Length: 0, elapsedMs: 1 },
    });

    const firstErr = await firstPromise;
    expect(firstErr).toBeInstanceOf(SolverCancelledError);
    expect(isSolverCancelledError(firstErr)).toBe(true);

    fake.emit({
      type: "RESULT",
      requestId: 2,
      result: { moves: ["U'"], phase1Length: 0, phase2Length: 1, elapsedMs: 1 },
    });
    const secondRes = await secondPromise;
    expect(secondRes.moves).toEqual(["U'"]);

    client.dispose();
    expect(fake.isTerminated()).toBe(true);
  });

  it("falls back when Worker is unavailable or errors, and respects cancel during fallback", async () => {
    const noWorker = new SolverClient({ createWorker: () => null });
    const syncRes = await noWorker.solve(applyMove(createSolvedCube(), "F2"));
    expect(syncRes.moves).toEqual(["F2"]);

    // Cancelling while fallback solve is in-flight rejects with SolverCancelledError
    const cancellingFallback = new SolverClient({ createWorker: () => null });
    const pendingFallback = cancellingFallback
      .solve(applyMove(createSolvedCube(), "R"))
      .catch((e) => e);
    cancellingFallback.cancel();
    expect(isSolverCancelledError(await pendingFallback)).toBe(true);

    const fake = createFakeWorker();
    const errClient = new SolverClient({ createWorker: () => fake.worker });
    const promise = errClient.solve(applyMove(createSolvedCube(), "D"));
    fake.emitError();
    const fallbackRes = await promise;
    expect(fallbackRes.moves).toEqual(["D'"]);
  });

  it("executes real worker request serialization and Supercube picture-mode solving", async () => {
    const client = new SolverClient({ createWorker: createInProcessWorker });
    client.warmUp();

    const state = applyMove(createSolvedCube(), "R");
    const colorRes = await client.solve(state, { solveCheckMode: "color" });
    expect(isSolved(applyMoves(state, colorRes.moves), "color")).toBe(true);

    const pictureRes = await client.solve(state, { solveCheckMode: "picture" });
    expect(isSolved(applyMoves(state, pictureRes.moves), "picture")).toBe(true);

    client.dispose();
  });

  it("returns ERROR response when worker receives invalid cubie payload", () => {
    const res = handleSolverRequest({
      type: "SOLVE",
      requestId: 9,
      cubies: [],
    });
    expect(res.type).toBe("ERROR");
    if (res.type === "ERROR") {
      expect(res.requestId).toBe(9);
      expect(res.message.length).toBeGreaterThan(0);
    }
  });
});
