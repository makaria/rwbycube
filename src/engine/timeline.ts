import type { Move } from "./types.ts";

export interface TimelineEntry {
  readonly move: Move;
  /** Monotonic elapsed ms since the first move (move #0 has atMs = 0). */
  readonly atMs: number;
  /** Lap ms since the previous move. */
  readonly gapMs: number;
  /** Pointer drag duration in ms (0 for keyboard moves). */
  readonly dragMs?: number;
}

export type ReplayMode = "smart" | "exact" | "uniform";

export interface ReplayScaleOptions {
  /** Constant gap used in `"uniform"` mode (defaults to 280ms). */
  uniformMs?: number;
  /** Gaps up to this threshold play 1:1 in `"smart"` mode (defaults to 800ms). */
  pauseThresholdMs?: number;
  /** Maximum compressed pause duration in `"smart"` mode before speed scaling (defaults to 1800ms). */
  maxPauseMs?: number;
}

/**
 * Scales an inter-move lap (`gapMs`) for 3D replay playback.
 * - `"exact"`: preserves raw speedcubing rhythm (`gapMs / speed`)
 * - `"uniform"`: steady beat for studying algorithms
 * - `"smart"`: keeps fast bursts 1:1 while smoothly compressing long pauses
 */
export function scaleGapMs(
  gapMs: number,
  mode: ReplayMode,
  speed = 1,
  options?: ReplayScaleOptions,
): number {
  const safeSpeed = Math.max(0.1, speed);
  const safeGap = Math.max(0, gapMs);

  if (mode === "exact") {
    return safeGap / safeSpeed;
  }

  if (mode === "uniform") {
    return (options?.uniformMs ?? 280) / safeSpeed;
  }

  const threshold = options?.pauseThresholdMs ?? 800;
  const maxPause = options?.maxPauseMs ?? 1800;
  if (safeGap <= threshold) {
    return safeGap / safeSpeed;
  }

  const compressed = Math.min(maxPause, threshold + Math.log2(safeGap / threshold) * 350);
  return compressed / safeSpeed;
}

/**
 * Derives a 3D turn animation duration from the upcoming scaled gap so fast bursts
 * stay ahead of the replay clock while hesitations rest cleanly after finishing.
 */
export function computeReplayTurnMs(nextScaledGapMs: number, speed = 1): number {
  const clampedSpeed = Math.max(0.5, Math.min(speed, 2));
  const maxAnimMs = 180 / clampedSpeed;
  return Math.max(55, Math.min(maxAnimMs, nextScaledGapMs * 0.85));
}
