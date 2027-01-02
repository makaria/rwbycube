import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_HISTORY_LIMIT,
  createCubePersistence,
  createMemoryStorageBackend,
} from "./cubePersistence.ts";
import { LEGACY_SOLVE_HISTORY_STORAGE_KEY } from "./solveHistory.ts";
import { createMemoryStorage } from "./store.ts";

describe("libs/cubePersistence", () => {
  it("records, loads, deletes, and clears solve history through the real persistence path", async () => {
    const backend = createMemoryStorageBackend();
    const persistence = createCubePersistence({
      backend,
      legacyStorage: null,
      onRestoreIssue: vi.fn(),
    });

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

  it("enforces DEFAULT_HISTORY_LIMIT pruning", async () => {
    const backend = createMemoryStorageBackend();
    const persistence = createCubePersistence({
      backend,
      legacyStorage: null,
      onRestoreIssue: vi.fn(),
    });

    for (let i = 0; i < DEFAULT_HISTORY_LIMIT + 5; i++) {
      await persistence.recordSolve({
        totalMs: 1000 + i,
        moveCount: 5,
        assisted: false,
        themeId: "rwby-default",
        scramble: ["R"],
        entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
      });
    }

    const loaded = await persistence.loadHistory();
    expect(loaded.entries).toHaveLength(DEFAULT_HISTORY_LIMIT);
    expect(loaded.entries[0]?.totalMs).toBe(1000 + DEFAULT_HISTORY_LIMIT + 4);
  });

  it("roundtrips active session and reports corrupt session via explicit callback", async () => {
    const onRestoreIssue = vi.fn();
    const backend = createMemoryStorageBackend();
    const persistence = createCubePersistence({
      backend,
      legacyStorage: null,
      onRestoreIssue,
    });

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

    const corrupt = createCubePersistence({
      backend: createMemoryStorageBackend({
        configs: {
          "rwbycube:active-session": { scramble: ["INVALID_MOVE"], entries: [] },
        },
      }),
      legacyStorage: null,
      onRestoreIssue,
    });
    expect(await corrupt.loadActiveSession()).toBeNull();
    expect(onRestoreIssue).toHaveBeenCalledWith("session");
  });

  it("preserves unreadable history rows and reports restore issue without crashing", async () => {
    const onRestoreIssue = vi.fn();
    const persistence = createCubePersistence({
      backend: createMemoryStorageBackend({
        history: [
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
      }),
      legacyStorage: null,
      onRestoreIssue,
    });

    const loaded = await persistence.loadHistory();
    expect(loaded.entries).toHaveLength(1);
    expect(loaded.entries[0]?.dbId).toBe(11);
    expect(loaded.unreadable).toEqual([{ id: 10, playedAt: 1000, unreadable: true }]);
    expect(onRestoreIssue).toHaveBeenCalledWith("history");
  });

  it("migrates legacy localStorage history once in chronological order and ignores corrupt legacy JSON", async () => {
    const legacyStorage = createMemoryStorage();
    legacyStorage.setItem(
      LEGACY_SOLVE_HISTORY_STORAGE_KEY,
      JSON.stringify([
        {
          id: "newest",
          totalMs: 4000,
          moveCount: 8,
          tps: 2,
          assisted: false,
          themeId: "rwby-default",
          scramble: ["U"],
          entries: [{ move: "U'", atMs: 0, gapMs: 0 }],
        },
        { bad: true },
        {
          id: "oldest",
          totalMs: 8000,
          moveCount: 16,
          tps: 2,
          assisted: false,
          themeId: "classic",
          scramble: ["R"],
          entries: [{ move: "R'", atMs: 0, gapMs: 0 }],
        },
      ]),
    );

    const backend = createMemoryStorageBackend();
    const persistence = createCubePersistence({
      backend,
      legacyStorage,
      onRestoreIssue: vi.fn(),
    });

    const firstLoad = await persistence.loadHistory();
    expect(firstLoad.entries.map((e) => e.id)).toEqual(["newest", "oldest"]);

    // Clearing history and reloading must NOT re-migrate legacy data a second time.
    await persistence.clearHistory();
    expect((await persistence.loadHistory()).entries).toEqual([]);

    // Corrupt legacy JSON is safely ignored.
    const corruptLegacy = createMemoryStorage();
    corruptLegacy.setItem(LEGACY_SOLVE_HISTORY_STORAGE_KEY, "{not-json");
    const safePersistence = createCubePersistence({
      backend: createMemoryStorageBackend(),
      legacyStorage: corruptLegacy,
      onRestoreIssue: vi.fn(),
    });
    expect((await safePersistence.loadHistory()).entries).toEqual([]);
  });
});
