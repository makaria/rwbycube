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
  onUndo,
  onRedo,
  onRetry,
  onHint,
  onSolve,
}: CubeActionBarProps) {
  const showAssists = showHintButton || showSolveButton;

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
          title="Undo (Ctrl/Cmd+Z)"
          className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!canRedo || animating}
          onClick={onRedo}
          title="Redo (Ctrl/Cmd+Shift+Z)"
          className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:hover:bg-white/10"
        >
          Redo
        </button>
        <button
          type="button"
          disabled={!canRetry || animating}
          onClick={onRetry}
          title={hasScramble ? "Restart current scramble from move 0" : "Reset to solved cube"}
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
              d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z"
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
