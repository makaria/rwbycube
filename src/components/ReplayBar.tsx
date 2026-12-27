import type { ReplayMode, TimelineEntry } from "../engine/index.ts";
import { formatDurationMs } from "../libs/format.ts";

interface ReplayBarProps {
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
  if (entries.length === 0) return null;

  const activeEntry = cursor > 0 ? entries[cursor - 1] : null;

  return (
    <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-black/10 bg-white/80 px-3.5 py-2.5 shadow-md backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/80">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Jump to start"
            disabled={cursor === 0}
            onClick={() => onStepTo(0)}
            className="rounded-lg px-2 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            |&lt;
          </button>
          <button
            type="button"
            aria-label="Step backward"
            disabled={cursor === 0}
            onClick={() => onStepTo(cursor - 1)}
            className="rounded-lg px-2 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            &lt;
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95"
          >
            {playing ? "Pause" : cursor >= entries.length ? "Replay" : "Play"}
          </button>
          <button
            type="button"
            aria-label="Step forward"
            disabled={cursor >= entries.length}
            onClick={() => onStepTo(cursor + 1)}
            className="rounded-lg px-2 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            &gt;
          </button>
          <button
            type="button"
            aria-label="Jump to end"
            disabled={cursor >= entries.length}
            onClick={() => onStepTo(entries.length)}
            className="rounded-lg px-2 py-1 text-xs font-semibold transition hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10"
          >
            &gt;|
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-medium">
          <span className="font-mono">
            {cursor}/{entries.length}
            {activeEntry ? ` · ${activeEntry.move}` : ""}
          </span>
          {activeEntry && activeEntry.gapMs > 0 ? (
            <span className="opacity-65">+{activeEntry.gapMs}ms</span>
          ) : null}
          {pausedNoticeMs !== null ? (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold">
              ⏸ {formatDurationMs(pausedNoticeMs)}
            </span>
          ) : null}
        </div>
      </div>

      <input
        type="range"
        aria-label="Replay timeline scrubber"
        min={0}
        max={entries.length}
        value={cursor}
        onChange={(e) => onStepTo(Number(e.target.value))}
        className="mt-2 h-1.5 w-full cursor-pointer accent-amber-600"
      />

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={replayMode === m.value}
              onClick={() => onChangeMode(m.value)}
              className={
                replayMode === m.value
                  ? "rounded-md bg-black/10 px-2 py-0.5 font-semibold dark:bg-white/15"
                  : "rounded-md px-2 py-0.5 opacity-65 hover:opacity-100"
              }
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => onChangeSpeed(s)}
              className={
                speed === s
                  ? "rounded-md bg-black/10 px-1.5 py-0.5 font-mono font-semibold dark:bg-white/15"
                  : "rounded-md px-1.5 py-0.5 font-mono opacity-65 hover:opacity-100"
              }
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
