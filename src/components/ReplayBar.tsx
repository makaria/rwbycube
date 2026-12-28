import type { ReplayMode, TimelineEntry } from "../engine/index.ts";
import { formatDurationMs } from "../libs/format.ts";

interface ReplayBarProps {
  visible: boolean;
  entries: readonly TimelineEntry[];
  cursor: number;
  playing: boolean;
  replayMode: ReplayMode;
  speed: number;
  pausedNoticeMs: number | null;
  onTogglePlay: () => void;
  onStepTo: (nextCursor: number) => void;
  onChangeMode: (mode: ReplayMode) => void;
  onChangeSpeed: (speed: number) => void;
}

const MODES: ReadonlyArray<{ value: ReplayMode; label: string }> = [
  { value: "smart", label: "Smart" },
  { value: "exact", label: "Exact" },
  { value: "uniform", label: "Study" },
];

const SPEEDS = [0.5, 1, 2] as const;

export default function ReplayBar({
  visible,
  entries,
  cursor,
  playing,
  replayMode,
  speed,
  pausedNoticeMs,
  onTogglePlay,
  onStepTo,
  onChangeMode,
  onChangeSpeed,
}: ReplayBarProps) {
  if (!visible) return null;

  const hasMoves = entries.length > 0;
  const activeEntry = cursor > 0 ? entries[cursor - 1] : null;

  return (
    <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-black/10 bg-white/80 px-2.5 py-1.5 shadow-md backdrop-blur-md sm:px-3.5 sm:py-2 dark:border-white/15 dark:bg-zinc-900/80">
      <div className="flex w-full items-center gap-1 sm:gap-1.5">
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label="Jump to start"
            disabled={!hasMoves || cursor === 0}
            onClick={() => onStepTo(0)}
            className="min-h-8 min-w-8 cursor-pointer rounded-lg px-1.5 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 max-sm:hidden dark:hover:bg-white/10"
          >
            |&lt;
          </button>
          <button
            type="button"
            aria-label="Step backward"
            disabled={!hasMoves || cursor === 0}
            onClick={() => onStepTo(cursor - 1)}
            className="flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg px-1.5 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M10.72 3.64a.75.75 0 00-1.15-.63l-5.5 4.25a.75.75 0 000 1.24l5.5 4.25a.75.75 0 001.18-.62V3.64z" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={playing ? "Pause replay" : "Play replay"}
            disabled={!hasMoves}
            onClick={onTogglePlay}
            className={`flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg px-2 py-1 text-xs font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
              playing
                ? "bg-amber-600 text-white hover:bg-amber-500"
                : "bg-black/10 hover:bg-black/15 dark:bg-white/15 dark:hover:bg-white/20"
            }`}
          >
            {playing ? (
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M4.5 3a1 1 0 00-1 1v8a1 1 0 001 1h1.5a1 1 0 001-1V4a1 1 0 00-1-1H4.5zm5.5 0a1 1 0 00-1 1v8a1 1 0 001 1h1.5a1 1 0 001-1V4a1 1 0 00-1-1H10z" />
              </svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
                <path d="M4.25 3.64a.75.75 0 011.15-.63l6.5 4.25a.75.75 0 010 1.24l-6.5 4.25a.75.75 0 01-1.15-.62V3.64z" />
              </svg>
            )}
          </button>
        </div>

        <input
          type="range"
          aria-label="Replay timeline scrubber"
          min={0}
          max={Math.max(1, entries.length)}
          value={cursor}
          disabled={!hasMoves}
          onChange={(e) => onStepTo(Number(e.target.value))}
          className="h-6 min-w-0 flex-1 cursor-pointer accent-amber-600 disabled:cursor-not-allowed disabled:opacity-45"
        />

        <span
          className={`min-w-[38px] shrink-0 text-center font-mono text-[11px] font-medium tabular-nums ${
            !hasMoves ? "opacity-55" : ""
          }`}
        >
          {cursor}/{entries.length}
        </span>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label="Step forward"
            disabled={!hasMoves || cursor >= entries.length}
            onClick={() => onStepTo(cursor + 1)}
            className="flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg px-1.5 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M5.28 3.64a.75.75 0 011.15-.63l5.5 4.25a.75.75 0 010 1.24l-5.5 4.25a.75.75 0 01-1.18-.62V3.64z" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Jump to end"
            disabled={!hasMoves || cursor >= entries.length}
            onClick={() => onStepTo(entries.length)}
            className="min-h-8 min-w-8 cursor-pointer rounded-lg px-1.5 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 max-sm:hidden dark:hover:bg-white/10"
          >
            &gt;|
          </button>
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <div className="flex items-center gap-1">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={replayMode === m.value}
              onClick={() => onChangeMode(m.value)}
              className={
                replayMode === m.value
                  ? "cursor-pointer rounded-md bg-black/10 px-2 py-0.5 font-semibold dark:bg-white/15"
                  : "cursor-pointer rounded-md px-2 py-0.5 opacity-65 hover:opacity-100"
              }
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {activeEntry ? (
            <span className="font-mono text-[10px] opacity-70">
              {activeEntry.move}
              {activeEntry.gapMs > 0 ? ` +${activeEntry.gapMs}ms` : ""}
            </span>
          ) : null}
          {pausedNoticeMs !== null ? (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold">
              ⏸ {formatDurationMs(pausedNoticeMs)}
            </span>
          ) : null}
          <div className="flex items-center gap-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => onChangeSpeed(s)}
                className={
                  speed === s
                    ? "cursor-pointer rounded-md bg-black/10 px-1.5 py-0.5 font-mono font-semibold dark:bg-white/15"
                    : "cursor-pointer rounded-md px-1.5 py-0.5 font-mono opacity-65 hover:opacity-100"
                }
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
