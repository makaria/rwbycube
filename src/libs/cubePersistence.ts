import { computeTps, type SolveSession } from "../engine/session.ts";
import type { TimelineEntry } from "../engine/timeline.ts";
import type { Move } from "../engine/types.ts";

type SolvePhase = SolveSession["phase"];
import {
  idbAddHistory,
  idbClearHistory,
  idbDeleteConfig,
  idbDeleteHistoryEntry,
  idbGetConfig,
  idbListHistory,
  idbSetConfig,
  isIdbAvailable,
} from "./idb.ts";
import { reportRestoreIssue } from "./restoreNotice.ts";
import {
  LEGACY_SOLVE_HISTORY_STORAGE_KEY,
  parseScrambleMoves,
  parseSolveRecordPayload,
  parseTimelineEntries,
  type LoadedSolveHistory,
  type PersistedSolveRecord,
  type SolveRecord,
  type UnreadableHistoryEntry,
} from "./solveHistory.ts";
import { getBrowserStorage } from "./store.ts";

export interface ActiveSessionSnapshot {
  readonly scramble: readonly Move[];
  readonly entries: readonly TimelineEntry[];
  readonly cursor: number;
  readonly phase: SolvePhase;
  readonly assisted: boolean;
  readonly totalMs: number;
}

export interface CubePersistenceAdapter {
  isAvailable: () => Promise<boolean>;
  loadActiveSession: () => Promise<ActiveSessionSnapshot | null>;
  saveActiveSession: (snapshot: ActiveSessionSnapshot | null) => Promise<void>;
  loadHistory: (limit?: number) => Promise<LoadedSolveHistory>;
  recordSolve: (
    record: Omit<SolveRecord, "id" | "completedAt" | "tps">,
  ) => Promise<PersistedSolveRecord | null>;
  deleteHistoryEntry: (dbId: number) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const GAME_ID = "rwbycube";
const SESSION_KEY = "rwbycube:active-session";
export const DEFAULT_HISTORY_LIMIT = 100;

export function parseActiveSessionSnapshot(raw: unknown): ActiveSessionSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<ActiveSessionSnapshot>;

  const scramble = parseScrambleMoves(candidate.scramble);
  const entries = parseTimelineEntries(candidate.entries);
  if (!scramble || !entries) return null;

  const phase: SolvePhase =
    candidate.phase === "idle" || candidate.phase === "solving" || candidate.phase === "solved"
      ? candidate.phase
      : "idle";

  const cursor =
    typeof candidate.cursor === "number" && Number.isInteger(candidate.cursor)
      ? Math.max(0, Math.min(candidate.cursor, entries.length))
      : entries.length;

  const totalMs =
    typeof candidate.totalMs === "number" && Number.isFinite(candidate.totalMs) && candidate.totalMs >= 0
      ? candidate.totalMs
      : 0;

  return {
    scramble,
    entries,
    cursor,
    phase,
    assisted: Boolean(candidate.assisted),
    totalMs,
  };
}

export function createCubePersistence(): CubePersistenceAdapter {
  let migratedLegacy = false;

  async function migrateLegacyHistoryIfEmpty(): Promise<void> {
    if (migratedLegacy) return;
    migratedLegacy = true;

    const storage = getBrowserStorage();
    if (!storage) return;
    const raw = storage.getItem(LEGACY_SOLVE_HISTORY_STORAGE_KEY);
    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      // Oldest first so IDB insertion order matches chronological order
      const valid = parsed
        .map(parseSolveRecordPayload)
        .filter((r): r is SolveRecord => r !== null)
        .reverse();
      for (const rec of valid) {
        await idbAddHistory(GAME_ID, rec, DEFAULT_HISTORY_LIMIT);
      }
    } catch {
      // Leave legacy storage untouched on parse error.
    }
  }

  return {
    isAvailable: isIdbAvailable,
    async loadActiveSession(): Promise<ActiveSessionSnapshot | null> {
      const raw = await idbGetConfig<unknown>(SESSION_KEY);
      if (raw === null) return null;
      const parsed = parseActiveSessionSnapshot(raw);
      if (!parsed) {
        reportRestoreIssue("session");
        return null;
      }
      return parsed;
    },
    async saveActiveSession(snapshot: ActiveSessionSnapshot | null): Promise<void> {
      if (snapshot === null) {
        await idbDeleteConfig(SESSION_KEY);
      } else {
        await idbSetConfig(SESSION_KEY, snapshot);
      }
    },
    async loadHistory(limit = DEFAULT_HISTORY_LIMIT): Promise<LoadedSolveHistory> {
      let rows = await idbListHistory<unknown>(GAME_ID, limit);
      if (rows.length === 0) {
        await migrateLegacyHistoryIfEmpty();
        rows = await idbListHistory<unknown>(GAME_ID, limit);
      }

      const entries: PersistedSolveRecord[] = [];
      const unreadable: UnreadableHistoryEntry[] = [];

      for (const row of rows) {
        const parsed = parseSolveRecordPayload(row.data);
        if (parsed) {
          entries.push({ ...parsed, dbId: row.id });
        } else {
          reportRestoreIssue("history");
          unreadable.push({ id: row.id, playedAt: row.playedAt, unreadable: true });
        }
      }

      return { entries, unreadable };
    },
    async recordSolve(
      record: Omit<SolveRecord, "id" | "completedAt" | "tps">,
    ): Promise<PersistedSolveRecord | null> {
      const full: SolveRecord = {
        ...record,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        completedAt: Date.now(),
        tps: computeTps(record.moveCount, record.totalMs),
      };
      const dbId = await idbAddHistory(GAME_ID, full, DEFAULT_HISTORY_LIMIT);
      if (dbId === null) return null;
      return { ...full, dbId };
    },
    async deleteHistoryEntry(dbId: number): Promise<void> {
      await idbDeleteHistoryEntry(dbId);
    },
    async clearHistory(): Promise<void> {
      await idbClearHistory(GAME_ID);
    },
  };
}

export interface InMemoryCubePersistenceInitial {
  available?: boolean;
  rawSession?: unknown;
  rawHistory?: Array<{ id: number; playedAt: number; data: unknown }>;
}

export function createInMemoryCubePersistence(
  initial: InMemoryCubePersistenceInitial = {},
): CubePersistenceAdapter {
  const available = initial.available ?? true;
  let rawSession: unknown = initial.rawSession ?? null;
  let rawHistory: Array<{ id: number; playedAt: number; data: unknown }> = initial.rawHistory
    ? [...initial.rawHistory]
    : [];
  let nextId = rawHistory.reduce((max, row) => Math.max(max, row.id), 0) + 1;

  return {
    async isAvailable(): Promise<boolean> {
      return available;
    },
    async loadActiveSession(): Promise<ActiveSessionSnapshot | null> {
      if (!available || rawSession === null || rawSession === undefined) return null;
      const parsed = parseActiveSessionSnapshot(rawSession);
      if (!parsed) {
        reportRestoreIssue("session");
        return null;
      }
      return parsed;
    },
    async saveActiveSession(snapshot: ActiveSessionSnapshot | null): Promise<void> {
      if (!available) return;
      rawSession = snapshot;
    },
    async loadHistory(limit = DEFAULT_HISTORY_LIMIT): Promise<LoadedSolveHistory> {
      if (!available) return { entries: [], unreadable: [] };
      const entries: PersistedSolveRecord[] = [];
      const unreadable: UnreadableHistoryEntry[] = [];
      for (const row of rawHistory.slice(0, limit)) {
        const parsed = parseSolveRecordPayload(row.data);
        if (parsed) {
          entries.push({ ...parsed, dbId: row.id });
        } else {
          reportRestoreIssue("history");
          unreadable.push({ id: row.id, playedAt: row.playedAt, unreadable: true });
        }
      }
      return { entries, unreadable };
    },
    async recordSolve(
      record: Omit<SolveRecord, "id" | "completedAt" | "tps">,
    ): Promise<PersistedSolveRecord | null> {
      if (!available) return null;
      const dbId = nextId++;
      const completedAt = Date.now();
      const full: SolveRecord = {
        ...record,
        id: `${completedAt}-${dbId}`,
        completedAt,
        tps: computeTps(record.moveCount, record.totalMs),
      };
      rawHistory = [{ id: dbId, playedAt: completedAt, data: full }, ...rawHistory].slice(
        0,
        DEFAULT_HISTORY_LIMIT,
      );
      return { ...full, dbId };
    },
    async deleteHistoryEntry(dbId: number): Promise<void> {
      rawHistory = rawHistory.filter((row) => row.id !== dbId);
    },
    async clearHistory(): Promise<void> {
      rawHistory = [];
    },
  };
}
