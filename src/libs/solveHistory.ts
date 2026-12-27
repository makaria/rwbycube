import { computeTps } from "../engine/session.ts";
import type { TimelineEntry } from "../engine/timeline.ts";
import type { Move } from "../engine/types.ts";
import { createJsonStore, type JsonStore, type StorageLike } from "./store.ts";

export interface SolveRecord {
  readonly id: string;
  readonly completedAt: number;
  readonly totalMs: number;
  readonly moveCount: number;
  readonly tps: number;
  readonly assisted: boolean;
  readonly themeId: string;
  readonly scramble: readonly Move[];
  readonly entries: readonly TimelineEntry[];
}

export interface SolveStats {
  readonly totalSolves: number;
  readonly pbMs: number | null;
  readonly ao5Ms: number | null;
  readonly ao12Ms: number | null;
  readonly averageTps: number | null;
}

const STORAGE_KEY = "rwbycube:solve-history:v1";
const MAX_HISTORY_RECORDS = 100;

function parseSolveHistory(raw: unknown): SolveRecord[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter(
      (item): item is SolveRecord =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SolveRecord).id === "string" &&
        typeof (item as SolveRecord).totalMs === "number" &&
        Array.isArray((item as SolveRecord).scramble) &&
        Array.isArray((item as SolveRecord).entries),
    )
    .slice(0, MAX_HISTORY_RECORDS);
}

export function createSolveHistoryStore(storage?: StorageLike | null): JsonStore<SolveRecord[]> {
  return createJsonStore<SolveRecord[]>({
    key: STORAGE_KEY,
    storage,
    fallback: () => [],
    parse: parseSolveHistory,
  });
}

export function appendSolveRecord(
  store: JsonStore<SolveRecord[]>,
  record: Omit<SolveRecord, "id" | "completedAt" | "tps">,
): SolveRecord {
  const full: SolveRecord = {
    ...record,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    completedAt: Date.now(),
    tps: computeTps(record.moveCount, record.totalMs),
  };
  const next = [full, ...store.get()].slice(0, MAX_HISTORY_RECORDS);
  store.set(next);
  return full;
}

function trimmedAverage(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const trimmed = sorted.length >= 3 ? sorted.slice(1, -1) : sorted;
  const sum = trimmed.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / trimmed.length);
}

export function computeSolveStats(records: readonly SolveRecord[]): SolveStats {
  const clean = records.filter((r) => !r.assisted && r.totalMs > 0);
  if (clean.length === 0) {
    return {
      totalSolves: records.length,
      pbMs: null,
      ao5Ms: null,
      ao12Ms: null,
      averageTps: null,
    };
  }

  let pbMs = Infinity;
  let tpsSum = 0;
  for (const r of clean) {
    if (r.totalMs < pbMs) pbMs = r.totalMs;
    tpsSum += r.tps;
  }

  const ao5Ms = clean.length >= 5 ? trimmedAverage(clean.slice(0, 5).map((r) => r.totalMs)) : null;
  const ao12Ms =
    clean.length >= 12 ? trimmedAverage(clean.slice(0, 12).map((r) => r.totalMs)) : null;

  return {
    totalSolves: records.length,
    pbMs,
    ao5Ms,
    ao12Ms,
    averageTps: tpsSum / clean.length,
  };
}
