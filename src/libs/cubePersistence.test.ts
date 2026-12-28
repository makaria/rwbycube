import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryCubePersistence } from "./cubePersistence.ts";
import { getRestoreIssues, resetRestoreIssuesForTests } from "./restoreNotice.ts";

describe("libs/cubePersistence", () => {
  beforeEach(() => {
    resetRestoreIssuesForTests();
  });

  it("records, loads, deletes, and clears solve history", async () => {
    const persistence = createInMemoryCubePersistence();

    const first = await persistence.recordSolve({
      totalMs: 12000,
      moveCount: 24,
      assisted: false,
      themeId: "rwby-default",
      scramble: ["R", "U"],
      entries: [{ move: "U'", atMs: 0, gapMs: 0 }],
    });
    expect(first?.dbId).toBe(1);

    const second = await persistence.recordSolve({
      totalMs: 9500,
      moveCount: 19,
      assisted: false,
      themeId: "classic",
      scramble: ["F"],
      entries: [{ move: "F'", atMs: 0, gapMs: 0 }],
    });
    expect(second?.dbId).toBe(2);

    const loaded = await persistence.loadHistory();
    expect(loaded.entries.map((e) => e.totalMs)).toEqual([9500, 12000]);
    expect(loaded.unreadable).toEqual([]);

    await persistence.deleteHistoryEntry(1);
    const afterDelete = await persistence.loadHistory();
    expect(afterDelete.entries.map((e) => e.dbId)).toEqual([2]);

    await persistence.clearHistory();
    const afterClear = await persistence.loadHistory();
    expect(afterClear.entries).toEqual([]);
  });

  it("roundtrips active session and rejects corrupt session with restore notice", async () => {
    const persistence = createInMemoryCubePersistence();
    await persistence.saveActiveSession({
      scramble: ["R", "U'"],
      entries: [{ move: "U", atMs: 0, gapMs: 0 }],
      cursor: 1,
      phase: "solving",
      assisted: false,
      totalMs: 1500,
    });

    const restored = await persistence.loadActiveSession();
    expect(restored).toEqual({
      scramble: ["R", "U'"],
      entries: [{ move: "U", atMs: 0, gapMs: 0 }],
      cursor: 1,
      phase: "solving",
      assisted: false,
      totalMs: 1500,
    });

    const corrupt = createInMemoryCubePersistence({
      rawSession: { scramble: ["INVALID_MOVE"], entries: [] },
    });
    expect(await corrupt.loadActiveSession()).toBeNull();
    expect(getRestoreIssues().map((i) => i.source)).toEqual(["session"]);
  });

  it("preserves unreadable history rows and reports restore issue without crashing", async () => {
    const persistence = createInMemoryCubePersistence({
      rawHistory: [
        { id: 10, playedAt: 1000, data: { broken: true } },
        {
          id: 11,
          playedAt: 2000,
          data: {
            id: "ok",
            totalMs: 5000,
            moveCount: 10,
            tps: 2,
            assisted: false,
            themeId: "rwby-default",
            scramble: ["R"],
            entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
          },
        },
      ],
    });

    const loaded = await persistence.loadHistory();
    expect(loaded.entries).toHaveLength(1);
    expect(loaded.entries[0].dbId).toBe(11);
    expect(loaded.unreadable).toEqual([{ id: 10, playedAt: 1000, unreadable: true }]);
    expect(getRestoreIssues().map((i) => i.source)).toEqual(["history"]);
  });
});
