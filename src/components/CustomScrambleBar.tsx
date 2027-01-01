import { useState, type FormEvent } from "react";
import type { Move } from "../engine/index.ts";

export interface CustomScrambleBarProps {
  moves: readonly Move[];
  animating: boolean;
  onUndo: () => void;
  onClear: () => void;
  onCancel: () => void;
  onApplyNotation: (raw: string) => { ok: boolean; error?: string };
  onStartGame: () => void;
  onShareChallenge: () => void;
}

/**
 * Floating toolbar shown during manual Custom Scramble crafting mode.
 * Players twist faces directly on the 3D cube or paste WCA notation, then start or share.
 */
export default function CustomScrambleBar({
  moves,
  animating,
  onUndo,
  onClear,
  onCancel,
  onApplyNotation,
  onStartGame,
  onShareChallenge,
}: CustomScrambleBarProps) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [notation, setNotation] = useState("");
  const [error, setError] = useState<string | null>(null);

  const hasMoves = moves.length > 0;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = onApplyNotation(notation);
    if (result.ok) {
      setError(null);
      setPasteOpen(false);
      setNotation("");
    } else {
      setError(result.error ?? "Invalid move notation");
    }
  };

  return (
    <div className="pointer-events-auto flex w-full max-w-lg flex-col gap-2 rounded-2xl border border-amber-500/35 bg-white/85 p-2.5 shadow-md backdrop-blur-md dark:bg-zinc-900/85">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] leading-none font-semibold text-amber-800 dark:text-amber-200">
            Custom Scramble
          </span>
          <span className="truncate text-xs font-medium opacity-75 tabular-nums">
            {moves.length} {moves.length === 1 ? "move" : "moves"}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={pasteOpen}
          onClick={() => {
            setPasteOpen((prev) => !prev);
            setError(null);
          }}
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-black/10 px-2.5 py-1 text-xs font-medium transition hover:bg-black/5 active:scale-95 dark:border-white/15 dark:hover:bg-white/10"
        >
          {pasteOpen ? "Hide Paste" : "Paste"}
        </button>
      </div>

      {pasteOpen ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={notation}
              onChange={(event) => {
                setNotation(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. R U R' U' F2 D'"
              aria-label="WCA scramble notation"
              className="min-h-9 min-w-0 flex-1 rounded-lg border border-black/15 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-amber-500 dark:border-white/20 dark:bg-zinc-800"
            />
            <button
              type="submit"
              disabled={!notation.trim()}
              className="min-h-9 shrink-0 cursor-pointer rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Apply
            </button>
          </div>
          {error ? (
            <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}
        </form>
      ) : !hasMoves ? (
        <p className="text-[11px] opacity-70">
          Twist faces on the cube or paste notation to set a starting state.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:flex-nowrap sm:gap-2">
        <div role="group" aria-label="Custom scramble editing" className="flex items-center gap-1">
          <button
            type="button"
            disabled={!hasMoves || animating}
            onClick={onUndo}
            title="Undo last scramble move (Ctrl/Cmd+Z)"
            className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!hasMoves || animating}
            onClick={onClear}
            className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium opacity-80 transition hover:bg-black/5 hover:opacity-100 active:scale-95 sm:px-3 sm:text-sm dark:hover:bg-white/10"
          >
            Cancel
          </button>
        </div>

        <div role="group" aria-label="Custom scramble actions" className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasMoves || animating}
            onClick={onShareChallenge}
            className="min-h-9 cursor-pointer rounded-xl border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:border-white/20 dark:hover:bg-white/10"
          >
            Share
          </button>
          <button
            type="button"
            disabled={!hasMoves || animating}
            onClick={onStartGame}
            className="min-h-9 cursor-pointer rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
          >
            Start Game
          </button>
        </div>
      </div>
    </div>
  );
}
