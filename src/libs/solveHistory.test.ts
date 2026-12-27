import { describe, expect, it } from "vitest";
import { appendSolveRecord, computeSolveStats, createSolveHistoryStore } from "./solveHistory.ts";
import { createMemoryStorage } from "./store.ts";

describe("libs/solveHistory", () => {
  it("computes PB, Ao5, and ignoring assisted solves", () => {
    const store = createSolveHistoryStore(createMemoryStorage());

    const times = [12000, 10000, 14000, 11000, 15000];
    for (const totalMs of times) {
      appendSolveRecord(store, {
        totalMs,
        moveCount: 50,
        assisted: false,
        themeId: "rwby-default",
        scramble: ["R", "U"],
        entries: [{ move: "U'", atMs: 0, gapMs: 0 }],
      });
    }

    // Assisted PB should not count toward official PB or Ao5
    appendSolveRecord(store, {
      totalMs: 4000,
      moveCount: 20,
      assisted: true,
      themeId: "rwby-default",
      scramble: ["R"],
      entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
    });

    const stats = computeSolveStats(store.get());
    expect(stats.totalSolves).toBe(6);
    expect(stats.pbMs).toBe(10000);
    // Trimmed average of [10000, 11000, 12000, 14000, 15000] drops 10000 & 15000 -> avg(11k, 12k, 14k) = 12333
    expect(stats.ao5Ms).toBe(12333);
    expect(stats.ao12Ms).toBeNull();
  });
});
