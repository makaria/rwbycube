import { applyMove, applyMoves, createSolvedCube, isSolved } from "./cubeState.ts";
import type { TimelineEntry } from "./timeline.ts";
import type { CubeState, Move, SolveCheckMode } from "./types.ts";

export type TimerPhase = "idle" | "inspecting" | "solving" | "solved";

export interface SolveSession {
  readonly scramble: readonly Move[];
  readonly entries: readonly TimelineEntry[];
  readonly cursor: number;
  readonly phase: TimerPhase;
  readonly assisted: boolean;
  readonly totalMs: number;
}

export function createFreshSession(scramble: readonly Move[] = []): SolveSession {
  return {
    scramble: [...scramble],
    entries: [],
    cursor: 0,
    phase: "idle",
    assisted: false,
    totalMs: 0,
  };
}

export function computeSessionState(
  scramble: readonly Move[],
  entries: readonly TimelineEntry[],
  cursor: number,
): CubeState {
  let state = applyMoves(createSolvedCube(), scramble);
  const clamped = Math.max(0, Math.min(cursor, entries.length));
  for (let i = 0; i < clamped; i++) {
    state = applyMove(state, entries[i].move);
  }
  return state;
}

export function recordMove(
  session: SolveSession,
  move: Move,
  nowElapsedMs: number,
  options?: {
    dragMs?: number;
    markAssisted?: boolean;
    solveCheckMode?: SolveCheckMode;
  },
): SolveSession {
  const restartingFromInitial = session.phase === "idle" && session.cursor === 0;
  const branched = !restartingFromInitial && session.cursor < session.entries.length;
  const activeEntries = restartingFromInitial
    ? []
    : branched
      ? session.entries.slice(0, session.cursor)
      : [...session.entries];
  const isFirstMove = activeEntries.length === 0;
  const prevAtMs = isFirstMove ? 0 : activeEntries[activeEntries.length - 1].atMs;
  const atMs = isFirstMove ? 0 : Math.max(prevAtMs, Math.round(nowElapsedMs));
  const gapMs = isFirstMove ? 0 : Math.max(0, atMs - prevAtMs);

  const nextEntries: TimelineEntry[] = [
    ...activeEntries,
    {
      move,
      atMs,
      gapMs,
      dragMs: options?.dragMs !== undefined ? Math.round(options.dragMs) : undefined,
    },
  ];
  const nextCursor = nextEntries.length;
  const nextState = computeSessionState(session.scramble, nextEntries, nextCursor);
  const solvedNow =
    session.scramble.length > 0 && isSolved(nextState, options?.solveCheckMode ?? "color");

  return {
    scramble: session.scramble,
    entries: nextEntries,
    cursor: nextCursor,
    phase: solvedNow ? "solved" : "solving",
    assisted:
      (restartingFromInitial ? false : session.assisted) ||
      branched ||
      Boolean(options?.markAssisted),
    totalMs: solvedNow ? Math.max(0, Math.round(nowElapsedMs)) : restartingFromInitial ? 0 : session.totalMs,
  };
}

export function stepCursor(session: SolveSession, nextCursor: number): SolveSession {
  const clamped = Math.max(0, Math.min(nextCursor, session.entries.length));
  return {
    ...session,
    cursor: clamped,
  };
}

export function computeTps(moveCount: number, totalMs: number): number {
  if (moveCount <= 0 || totalMs <= 0) return 0;
  return moveCount / (totalMs / 1000);
}
