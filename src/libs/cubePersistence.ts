import { computeTps, type SolveSession } from "../engine/session.ts";
import type { TimelineEntry } from "../engine/timeline.ts";
import type { Move } from "../engine/types.ts";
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
import { reportRestoreIssue, type RestoreIssue } from "./restoreNotice.ts";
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
import { getBrowserStorage, type StorageLike } from "./store.ts";

type SolvePhase = SolveSession["phase"];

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

export interface CubeHistoryRow<T = unknown> {
  readonly id: number;
  readonly playedAt: number;
  readonly data: T;
}

/**
 * Low-level raw persistence seam with two real adapters:
 * IndexedDB in production (`createIdbStorageBackend`) and in-memory rows in tests
 * (`createMemoryStorageBackend`).
 */
export interface CubeStorageBackend {
  isAvailable: () => Promise<boolean>;
  getConfig: <T>(key: string) => Promise<T | null>;
  setConfig: <T>(key: string, value: T) => Promise<void>;
  deleteConfig: (key: string) => Promise<void>;
  listHistory: <T>(gameId: string, limit: number) => Promise<CubeHistoryRow<T>[]>;
  addHistory: <T>(gameId: string, data: T, limit: number) => Promise<number | null>;
  deleteHistoryEntry: (id: number) => Promise<void>;
  clearHistory: (gameId: string) => Promise<void>;
}

export interface CubePersistenceOptions {
  backend?: CubeStorageBackend;
  legacyStorage?: StorageLike | null;
  onRestoreIssue?: (source: RestoreIssue["source"]) => void;
}

const GAME_ID = "rwbycube";
const SESSION_KEY = "rwbycube:active-session";
export const DEFAULT_HISTORY_LIMIT = 100;

export function createIdbStorageBackend(): CubeStorageBackend {
  return {
    isAvailable: isIdbAvailable,
    getConfig: idbGetConfig,
    setConfig: idbSetConfig,
    deleteConfig: idbDeleteConfig,
    listHistory: idbListHistory,
    addHistory: idbAddHistory,
    deleteHistoryEntry: idbDeleteHistoryEntry,
    clearHistory: idbClearHistory,
  };
}

export interface MemoryStorageBackendInitial {
  available?: boolean;
  configs?: Record<string, unknown>;
  history?: Array<{ id: number; gameId?: string; playedAt: number; data: unknown }>;
}

export function createMemoryStorageBackend(
  initial: MemoryStorageBackendInitial = {},
): CubeStorageBackend {
  const available = initial.available ?? true;
  const configs = new Map<string, unknown>(Object.entries(initial.configs ?? {}));
  let rows: Array<{ id: number; gameId: string; playedAt: number; data: unknown }> = (
    initial.history ?? []
  ).map((row) => ({
    id: row.id,
    gameId: row.gameId ?? GAME_ID,
    playedAt: row.playedAt,
    data: row.data,
  }));
  let nextId = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;

  return {
    async isAvailable(): Promise<boolean> {
      return available;
    },
    async getConfig<T>(key: string): Promise<T | null> {
      if (!available || !configs.has(key)) return null;
      return configs.get(key) as T;
    },
    async setConfig<T>(key: string, value: T): Promise<void> {
      if (!available) return;
      configs.set(key, value);
    },
    async deleteConfig(key: string): Promise<void> {
      if (!available) return;
      configs.delete(key);
    },
    async listHistory<T>(gameId: string, limit: number): Promise<CubeHistoryRow<T>[]> {
      if (!available) return [];
      return rows
        .filter((row) => row.gameId === gameId)
        .sort((a, b) => b.playedAt - a.playedAt || b.id - a.id)
        .slice(0, limit)
        .map((row) => ({
          id: row.id,
          playedAt: row.playedAt,
          data: row.data as T,
        }));
    },
    async addHistory<T>(gameId: string, data: T, limit: number): Promise<number | null> {
      if (!available) return null;
      const id = nextId++;
      rows.push({ id, gameId, playedAt: Date.now(), data });
      const gameRows = rows
        .filter((row) => row.gameId === gameId)
        .sort((a, b) => b.playedAt - a.playedAt || b.id - a.id);
      if (gameRows.length > limit) {
        const dropIds = new Set(gameRows.slice(limit).map((row) => row.id));
        rows = rows.filter((row) => !dropIds.has(row.id));
      }
      return id;
    },
    async deleteHistoryEntry(id: number): Promise<void> {
      if (!available) return;
      rows = rows.filter((row) => row.id !== id);
    },
    async clearHistory(gameId: string): Promise<void> {
      if (!available) return;
      rows = rows.filter((row) => row.gameId !== gameId);
    },
  };
}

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

export function createCubePersistence(
  options: CubePersistenceOptions = {},
): CubePersistenceAdapter {
  const backend = options.backend ?? createIdbStorageBackend();
  const legacyStorage =
    options.legacyStorage !== undefined ? options.legacyStorage : getBrowserStorage();
  const onRestoreIssue = options.onRestoreIssue ?? reportRestoreIssue;
  let migratedLegacy = false;

  async function migrateLegacyHistoryIfEmpty(): Promise<void> {
    if (migratedLegacy) return;
    migratedLegacy = true;

    if (!legacyStorage) return;
    const raw = legacyStorage.getItem(LEGACY_SOLVE_HISTORY_STORAGE_KEY);
    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      // Oldest first so insertion order matches chronological order
      const valid = parsed
        .map(parseSolveRecordPayload)
        .filter((r): r is SolveRecord => r !== null)
        .reverse();
      for (const rec of valid) {
        await backend.addHistory(GAME_ID, rec, DEFAULT_HISTORY_LIMIT);
      }
    } catch {
      // Leave legacy storage untouched on parse error.
    }
  }

  return {
    isAvailable: () => backend.isAvailable(),
    async loadActiveSession(): Promise<ActiveSessionSnapshot | null> {
      const raw = await backend.getConfig<unknown>(SESSION_KEY);
      if (raw === null) return null;
      const parsed = parseActiveSessionSnapshot(raw);
      if (!parsed) {
        onRestoreIssue("session");
        return null;
      }
      return parsed;
    },
    async saveActiveSession(snapshot: ActiveSessionSnapshot | null): Promise<void> {
      if (snapshot === null) {
        await backend.deleteConfig(SESSION_KEY);
      } else {
        await backend.setConfig(SESSION_KEY, snapshot);
      }
    },
    async loadHistory(limit = DEFAULT_HISTORY_LIMIT): Promise<LoadedSolveHistory> {
      let rows = await backend.listHistory<unknown>(GAME_ID, limit);
      if (rows.length === 0) {
        await migrateLegacyHistoryIfEmpty();
        rows = await backend.listHistory<unknown>(GAME_ID, limit);
      }

      const entries: PersistedSolveRecord[] = [];
      const unreadable: UnreadableHistoryEntry[] = [];

      for (const row of rows) {
        const parsed = parseSolveRecordPayload(row.data);
        if (parsed) {
          entries.push({ ...parsed, dbId: row.id });
        } else {
          onRestoreIssue("history");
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
      const dbId = await backend.addHistory(GAME_ID, full, DEFAULT_HISTORY_LIMIT);
      if (dbId === null) return null;
      return { ...full, dbId };
    },
    async deleteHistoryEntry(dbId: number): Promise<void> {
      await backend.deleteHistoryEntry(dbId);
    },
    async clearHistory(): Promise<void> {
      await backend.clearHistory(GAME_ID);
    },
  };
}
