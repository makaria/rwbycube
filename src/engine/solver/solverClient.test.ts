import { describe, expect, it, vi } from "vitest";
import { applyMove, createSolvedCube } from "../index.ts";
import type { SolverWorkerRequest, SolverWorkerResponse } from "./solver.worker.ts";
import { SolverClient, type SolverWorkerLike } from "./solverClient.ts";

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
    expect(firstErr).toBeInstanceOf(Error);
    expect((firstErr as Error).message).toBe("SOLVE_CANCELLED");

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

  it("falls back synchronously when Worker is unavailable or errors", async () => {
    const noWorker = new SolverClient({ createWorker: () => null });
    const syncRes = await noWorker.solve(applyMove(createSolvedCube(), "F2"));
    expect(syncRes.moves).toEqual(["F2"]);

    const fake = createFakeWorker();
    const errClient = new SolverClient({ createWorker: () => fake.worker });
    const promise = errClient.solve(applyMove(createSolvedCube(), "D"));
    fake.emitError();
    const fallbackRes = await promise;
    expect(fallbackRes.moves).toEqual(["D'"]);
  });

  it("serializes cubies for off-thread Supercube solving in picture mode", async () => {
    const fake = createFakeWorker();
    const client = new SolverClient({ createWorker: () => fake.worker });
    const state = applyMove(createSolvedCube(), "R");
    const promise = client.solve(state, { solveCheckMode: "picture" });

    expect(fake.posted[0]?.type).toBe("SOLVE");
    if (fake.posted[0]?.type === "SOLVE") {
      expect(fake.posted[0].cubies).toHaveLength(26);
    }

    fake.emit({
      type: "RESULT",
      requestId: 1,
      result: { moves: ["R'"], phase1Length: 1, phase2Length: 0, elapsedMs: 1 },
    });
    const res = await promise;
    expect(res.moves).toEqual(["R'"]);
  });
});
