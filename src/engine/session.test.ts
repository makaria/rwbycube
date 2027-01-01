import { describe, expect, it } from "vitest";
import { createSolvedCube, invertMove, isSolved } from "./index.ts";
import {
  computeSessionState,
  computeTps,
  createFreshSession,
  recordMove,
  stepCursor,
} from "./session.ts";

describe("engine/session", () => {
  it("records timestamped moves, detects solve, and computes TPS", () => {
    const scramble = ["R", "U"] as const;
    let session = createFreshSession(scramble);
    expect(session.phase).toBe("idle");
    expect(isSolved(computeSessionState(session.scramble, session.entries, session.cursor))).toBe(
      false,
    );

    session = recordMove(session, invertMove("U"), 0);
    expect(session.phase).toBe("solving");
    expect(session.entries[0].atMs).toBe(0);
    expect(session.entries[0].gapMs).toBe(0);

    session = recordMove(session, invertMove("R"), 450, { dragMs: 95 });
    expect(session.phase).toBe("solved");
    expect(session.totalMs).toBe(450);
    expect(session.entries[1].gapMs).toBe(450);
    expect(session.entries[1].dragMs).toBe(95);
    expect(session.assisted).toBe(false);
    expect(computeTps(2, 450)).toBeCloseTo(4.444, 2);
  });

  it("supports scrubbing cursor and branching mid-replay (marks assisted)", () => {
    let session = createFreshSession(["R", "U"]);
    session = recordMove(session, "U'", 0);
    session = recordMove(session, "F", 300);
    session = recordMove(session, "L", 700);

    const scrubbed = stepCursor(session, 1);
    expect(scrubbed.cursor).toBe(1);
    expect(computeSessionState(scrubbed.scramble, scrubbed.entries, scrubbed.cursor).cubies).toHaveLength(
      26,
    );

    const branched = recordMove(scrubbed, "R'", 900);
    expect(branched.entries).toHaveLength(2);
    expect(branched.entries[1].move).toBe("R'");
    expect(branched.assisted).toBe(true);
    expect(createSolvedCube().cubies).toHaveLength(26);
  });

  it("starts a clean unassisted solve when twisting from a loaded idle history replay at cursor 0", () => {
    const loaded = {
      scramble: ["R", "U"] as const,
      entries: [
        { move: "U'" as const, atMs: 0, gapMs: 0 },
        { move: "R'" as const, atMs: 450, gapMs: 450 },
      ],
      cursor: 0,
      phase: "idle" as const,
      assisted: true,
      totalMs: 450,
    };

    const restarted = recordMove(loaded, "U'", 0);
    expect(restarted.phase).toBe("solving");
    expect(restarted.assisted).toBe(false);
    expect(restarted.totalMs).toBe(0);
    expect(restarted.entries).toHaveLength(1);
    expect(restarted.cursor).toBe(1);
  });
});
