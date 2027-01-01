import { formatShortcutDisplay, isMacPlatform, type ShortcutMap } from "../libs/shortcuts.ts";

export interface CubeActionBarProps {
  animating: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canRetry: boolean;
  hasScramble: boolean;
  canHint: boolean;
  canSolve: boolean;
  hintBusy: boolean;
  showHintButton: boolean;
  showSolveButton: boolean;
  shortcuts: ShortcutMap;
  onUndo: () => void;
  onRedo: () => void;
  onRetry: () => void;
  onHint: () => void;
  onSolve: () => void;
}

/**
 * Play-focused action bar below the 3D cube (matched to ReplayBar's `w-full max-w-lg` width):
 * 1. Move & Attempt: Undo, Redo, & Retry
 * 2. Assists (toggleable in Settings): Hint & Solve
 */
export default function CubeActionBar({
  animating,
  canUndo,
  canRedo,
  canRetry,
  hasScramble,
  canHint,
  canSolve,
  hintBusy,
  showHintButton,
  showSolveButton,
  shortcuts,
  onUndo,
  onRedo,
  onRetry,
  onHint,
  onSolve,
}: CubeActionBarProps) {
  const showAssists = showHintButton || showSolveButton;
  const isMac = isMacPlatform();
  const withShortcut = (label: string, combo: string | null) =>
    combo ? `${label} (${formatShortcutDisplay(combo, isMac)})` : label;

  return (
    <div
      className={`pointer-events-auto flex w-full max-w-lg flex-wrap items-center gap-1.5 rounded-2xl border border-black/10 bg-white/80 p-1.5 shadow-md backdrop-blur-md sm:flex-nowrap sm:gap-2 dark:border-white/15 dark:bg-zinc-900/80 ${
        showAssists ? "justify-between" : "justify-center"
      }`}
    >
      <div
        role="group"
        aria-label="Move and attempt controls"
        className="flex items-center gap-0.5 sm:gap-1"
      >
        <button
          type="button"
          disabled={!canUndo || animating}
          onClick={onUndo}
          title={withShortcut("Undo", shortcuts["action.undo"])}
          className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!canRedo || animating}
          onClick={onRedo}
          title={withShortcut("Redo", shortcuts["action.redo"])}
          className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
        >
          Redo
        </button>
        <button
          type="button"
          disabled={!canRetry || animating}
          onClick={onRetry}
          title={withShortcut(
            hasScramble ? "Restart current scramble from move 0" : "Reset to solved cube",
            shortcuts["action.retry"],
          )}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium opacity-85 transition hover:bg-black/5 hover:opacity-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-3.5 w-3.5 shrink-0 opacity-75"
          >
            <path
              fillRule="evenodd"
              d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466l-.312-.311h2.433a.75.75 0 000-1.5H3.989a.75.75 0 00-.75.75v4.242a.75.75 0 001.5 0v-2.43l.31.31a7 7 0 0011.712-3.138.75.75 0 00-1.449-.39zm1.23-3.723a.75.75 0 00.219-.53V2.929a.75.75 0 00-1.5 0V5.36l-.31-.31A7 7 0 003.239 8.188a.75.75 0 101.448.389A5.5 5.5 0 0113.89 6.11l.311.31h-2.432a.75.75 0 000 1.5h4.243a.75.75 0 00.53-.219z"
              clipRule="evenodd"
            />
          </svg>
          <span>Retry</span>
        </button>
      </div>

      {showAssists ? (
        <>
          <div className="h-5 w-px bg-black/10 dark:bg-white/15" aria-hidden="true" />
          <div
            role="group"
            aria-label="Assist controls"
            className="flex items-center gap-1"
          >
            {showHintButton ? (
              <button
                type="button"
                disabled={!canHint}
                onClick={onHint}
                title={withShortcut("Show best next move hint", shortcuts["action.hint"])}
                className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
              >
                {hintBusy ? "Thinking…" : "Hint"}
              </button>
            ) : null}
            {showSolveButton ? (
              <button
                type="button"
                disabled={!canSolve}
                onClick={onSolve}
                title="Animate the remaining solution (not saved to history)"
                className="min-h-9 cursor-pointer rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm dark:text-amber-200"
              >
                Solve
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
