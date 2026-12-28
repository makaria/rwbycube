import { describe, expect, it } from "vitest";
import { computeSolveStats, parseSolveRecordPayload, type SolveRecord } from "./solveHistory.ts";

describe("libs/solveHistory", () => {
  it("computes PB, Ao5, and ignores assisted solves", () => {
    const times = [12000, 10000, 14000, 11000, 15000];
    const records: SolveRecord[] = times.map((totalMs, idx) => ({
      id: `solve-${idx}`,
      completedAt: 1000 + idx,
      totalMs,
      moveCount: 50,
      tps: 50 / (totalMs / 1000),
      assisted: false,
      themeId: "rwby-default",
      scramble: ["R", "U"],
      entries: [{ move: "U'", atMs: 0, gapMs: 0 }],
    }));

    // Assisted PB should not count toward official PB or Ao5
    records.push({
      id: "solve-assisted",
      completedAt: 2000,
      totalMs: 4000,
      moveCount: 20,
      tps: 5,
      assisted: true,
      themeId: "rwby-default",
      scramble: ["R"],
      entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
    });

    const stats = computeSolveStats(records);
    expect(stats.totalSolves).toBe(6);
    expect(stats.pbMs).toBe(10000);
    // Trimmed average of [10000, 11000, 12000, 14000, 15000] drops 10000 & 15000 -> avg(11k, 12k, 14k) = 12333
    expect(stats.ao5Ms).toBe(12333);
    expect(stats.ao12Ms).toBeNull();
  });

  it("validates solve record payloads and rejects corrupt scrambles or entries", () => {
    expect(parseSolveRecordPayload({ id: "x", totalMs: 1000, scramble: ["NOPE"], entries: [] })).toBeNull();
    const valid = parseSolveRecordPayload({
      id: "ok",
      totalMs: 2500,
      scramble: ["R", "U'"],
      entries: [{ move: "U", atMs: 0, gapMs: 0 }],
    });
    expect(valid?.moveCount).toBe(1);
    expect(valid?.scramble).toEqual(["R", "U'"]);
  });
});
