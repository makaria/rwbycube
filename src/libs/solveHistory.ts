import { computeTps } from "../engine/session.ts";
import { isMove } from "../engine/moves.ts";
import type { TimelineEntry } from "../engine/timeline.ts";
import type { Move } from "../engine/types.ts";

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

export type PersistedSolveRecord = SolveRecord & { readonly dbId?: number };

export interface UnreadableHistoryEntry {
  readonly id: number;
  readonly playedAt: number;
  readonly unreadable: true;
}

export interface LoadedSolveHistory {
  readonly entries: PersistedSolveRecord[];
  readonly unreadable: UnreadableHistoryEntry[];
}

export interface SolveStats {
  readonly totalSolves: number;
  readonly pbMs: number | null;
  readonly ao5Ms: number | null;
  readonly ao12Ms: number | null;
  readonly averageTps: number | null;
}

export const LEGACY_SOLVE_HISTORY_STORAGE_KEY = "rwbycube:solve-history:v1";

export function parseScrambleMoves(raw: unknown): Move[] | null {
  if (!Array.isArray(raw)) return null;
  for (const m of raw) {
    if (typeof m !== "string" || !isMove(m)) return null;
  }
  return [...raw];
}

export function parseTimelineEntries(raw: unknown): TimelineEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: TimelineEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const e = entry as Partial<TimelineEntry>;
    if (
      typeof e.move !== "string" ||
      !isMove(e.move) ||
      typeof e.atMs !== "number" ||
      !Number.isFinite(e.atMs) ||
      typeof e.gapMs !== "number" ||
      !Number.isFinite(e.gapMs)
    ) {
      return null;
    }
    parsed.push({
      move: e.move,
      atMs: e.atMs,
      gapMs: e.gapMs,
      ...(typeof e.dragMs === "number" && Number.isFinite(e.dragMs) ? { dragMs: e.dragMs } : {}),
    });
  }
  return parsed;
}

export function parseSolveRecordPayload(raw: unknown): SolveRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<SolveRecord>;
  if (
    typeof item.id !== "string" ||
    typeof item.totalMs !== "number" ||
    !Number.isFinite(item.totalMs) ||
    item.totalMs < 0
  ) {
    return null;
  }

  const scramble = parseScrambleMoves(item.scramble);
  const parsedEntries = parseTimelineEntries(item.entries);
  if (!scramble || !parsedEntries) return null;

  const moveCount =
    typeof item.moveCount === "number" && Number.isFinite(item.moveCount)
      ? item.moveCount
      : parsedEntries.length;
  const completedAt =
    typeof item.completedAt === "number" && Number.isFinite(item.completedAt)
      ? item.completedAt
      : Date.now();
  const tps =
    typeof item.tps === "number" && Number.isFinite(item.tps)
      ? item.tps
      : computeTps(moveCount, item.totalMs);

  return {
    id: item.id,
    completedAt,
    totalMs: item.totalMs,
    moveCount,
    tps,
    assisted: Boolean(item.assisted),
    themeId: typeof item.themeId === "string" ? item.themeId : "rwby-default",
    scramble,
    entries: parsedEntries,
  };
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
