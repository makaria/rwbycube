import type { RefObject } from "react";
import { formatDurationMs } from "../libs/format.ts";
import { formatShortcutDisplay, isMacPlatform, type ShortcutMap } from "../libs/shortcuts.ts";

export type PanelId = "themes" | "history" | "settings";

export interface TopHudProps {
  timerSpanRef: RefObject<HTMLSpanElement | null>;
  totalMs: number;
  cursor: number;
  tps: number;
  currentlySolved: boolean;
  needsCenterAlign: boolean;
  animating: boolean;
  showActionBar: boolean;
  showCustomScrambleButton: boolean;
  inCustomScramble: boolean;
  canRetry: boolean;
  hasScramble: boolean;
  canShare: boolean;
  shareCopied: boolean;
  storageAvailable: boolean;
  historyCount: number;
  activePanel: PanelId | null;
  shortcuts: ShortcutMap;
  onNewGame: () => void;
  onEnterCustomScramble: () => void;
  onRetry: () => void;
  onResetCamera: () => void;
  onOpenGuide: () => void;
  onShare: () => void;
  onTogglePanel: (panel: PanelId) => void;
}

/**
 * Top floating HUD: left single-line status pill (timer, moves, TPS, Centers) and right
 * actions stacked vertically on mobile (< sm) so long times never wrap.
 */
export default function TopHud({
  timerSpanRef,
  totalMs,
  cursor,
  tps,
  currentlySolved,
  needsCenterAlign,
  animating,
  showActionBar,
  showCustomScrambleButton,
  inCustomScramble,
  canRetry,
  hasScramble,
  canShare,
  shareCopied,
  storageAvailable,
  historyCount,
  activePanel,
  shortcuts,
  onNewGame,
  onEnterCustomScramble,
  onRetry,
  onResetCamera,
  onOpenGuide,
  onShare,
  onTogglePanel,
}: TopHudProps) {
  const isMac = isMacPlatform();
  const withShortcut = (label: string, combo: string | null) =>
    combo ? `${label} (${formatShortcutDisplay(combo, isMac)})` : label;
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-2 pl-[max(0.75rem,env(safe-area-inset-left))] sm:items-center sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pb-4 sm:pl-[max(1rem,env(safe-area-inset-left))]">
      <div className="pointer-events-auto flex min-w-0 items-center gap-2">
        <h1 className="sr-only text-base font-semibold tracking-tight sm:not-sr-only sm:text-lg">
          RWBY Cube
        </h1>
        <div className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 bg-white/75 px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur-md sm:gap-2 sm:px-3 dark:border-white/15 dark:bg-zinc-900/75">
          <span
            className={
              currentlySolved
                ? "h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                : "h-2 w-2 shrink-0 rounded-full bg-amber-500"
            }
            aria-hidden="true"
          />
          <span ref={timerSpanRef} className="font-mono font-semibold tabular-nums">
            {totalMs > 0 && cursor > 0 ? formatDurationMs(totalMs) : "0.00s"}
          </span>
          <span className="opacity-65 tabular-nums">
            · {cursor} {cursor === 1 ? "move" : "moves"}
          </span>
          {tps > 0 ? (
            <span className="hidden opacity-65 tabular-nums sm:inline">
              · {tps.toFixed(1)} TPS
            </span>
          ) : null}
          {needsCenterAlign ? (
            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-800 dark:text-amber-200">
              Centers
            </span>
          ) : null}
        </div>
      </div>

      <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <button
          type="button"
          disabled={animating || inCustomScramble}
          onClick={onNewGame}
          aria-label="New Game"
          title={withShortcut("New Game (Scramble)", shortcuts["action.newGame"])}
          className={`inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3 sm:text-sm ${
            currentlySolved
              ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              : "border border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 shrink-0 opacity-85 sm:h-3.5 sm:w-3.5"
          >
            <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
          </svg>
          <span className="hidden sm:inline">New Game</span>
        </button>

        {showCustomScrambleButton && !inCustomScramble ? (
          <button
            type="button"
            disabled={animating}
            onClick={onEnterCustomScramble}
            aria-label="Custom Scramble"
            title="Craft a custom starting scramble"
            className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4 shrink-0 opacity-75 sm:hidden"
            >
              <path d="M5.433 13.917l1.262-3.155A4 4 0 017.58 9.42l6.92-6.918a2.121 2.121 0 013 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 01-.65-.65z" />
              <path d="M3.5 5.75c0-.69.56-1.25 1.25-1.25H10A.75.75 0 0010 3H4.75A2.75 2.75 0 002 5.75v9.5A2.75 2.75 0 004.75 18h9.5A2.75 2.75 0 0017 15.25V10a.75.75 0 00-1.5 0v5.25c0 .69-.56 1.25-1.25 1.25h-9.5c-.69 0-1.25-.56-1.25-1.25v-9.5z" />
            </svg>
            <span className="hidden sm:inline">Custom</span>
          </button>
        ) : null}

        {!showActionBar ? (
          <button
            type="button"
            disabled={!canRetry || animating || inCustomScramble}
            onClick={onRetry}
            aria-label={hasScramble ? "Retry current scramble" : "Retry — reset to solved cube"}
            title={withShortcut(
              hasScramble ? "Retry Scramble" : "Reset Cube",
              shortcuts["action.retry"],
            )}
            className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4 shrink-0 opacity-75 sm:hidden"
            >
              <path
                fillRule="evenodd"
                d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466l-.312-.311h2.433a.75.75 0 000-1.5H3.989a.75.75 0 00-.75.75v4.242a.75.75 0 001.5 0v-2.43l.31.31a7 7 0 0011.712-3.138.75.75 0 00-1.449-.39zm1.23-3.723a.75.75 0 00.219-.53V2.929a.75.75 0 00-1.5 0V5.36l-.31-.31A7 7 0 003.239 8.188a.75.75 0 101.448.389A5.5 5.5 0 0113.89 6.11l.311.31h-2.432a.75.75 0 000 1.5h4.243a.75.75 0 00.53-.219z"
                clipRule="evenodd"
              />
            </svg>
            <span className="hidden sm:inline">Retry</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onResetCamera}
          aria-label="Reset View"
          title={withShortcut("Reset View", shortcuts["action.resetView"])}
          className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 shrink-0 opacity-75 sm:hidden"
          >
            <path
              fillRule="evenodd"
              d="M1 8a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 018.07 3h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0016.07 6H17a2 2 0 012 2v7a2 2 0 01-2 2H3a2 2 0 01-2-2V8zm13.5 3a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM10 14a3 3 0 100-6 3 3 0 000 6z"
              clipRule="evenodd"
            />
          </svg>
          <span className="hidden sm:inline">Reset View</span>
        </button>

        <button
          type="button"
          onClick={onOpenGuide}
          aria-label="How to play and tips"
          title="How to play & tips"
          className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 opacity-75"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM8.94 6.94a.75.75 0 11-1.061-1.061 3 3 0 112.871 5.026v.345a.75.75 0 01-1.5 0v-.5c0-.72.57-1.172 1.081-1.287A1.5 1.5 0 108.94 6.94zM10 15a1 1 0 100-2 1 1 0 000 2z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        <div className="hidden items-center gap-2 lg:flex">
          <button
            type="button"
            disabled={!canShare}
            onClick={onShare}
            className="inline-grid min-h-9 cursor-pointer place-items-center rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            <span
              aria-hidden={shareCopied}
              className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${
                shareCopied ? "invisible" : ""
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 shrink-0 opacity-75"
              >
                <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .792l6.733 3.367a2.5 2.5 0 11-.671 1.341l-6.733-3.367a2.5 2.5 0 110-3.475l6.733-3.366A2.52 2.52 0 0113 4.5z" />
              </svg>
              <span>Share</span>
            </span>
            <span
              aria-hidden={!shareCopied}
              className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${
                shareCopied ? "" : "invisible"
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 shrink-0 opacity-75"
              >
                <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .792l6.733 3.367a2.5 2.5 0 11-.671 1.341l-6.733-3.367a2.5 2.5 0 110-3.475l6.733-3.366A2.52 2.52 0 0113 4.5z" />
              </svg>
              <span>Copied!</span>
            </span>
          </button>

          {storageAvailable ? (
            <button
              type="button"
              aria-expanded={activePanel === "history"}
              aria-controls={activePanel === "history" ? "rwby-history-dialog" : undefined}
              onClick={() => onTogglePanel("history")}
              className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
                activePanel === "history"
                  ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
              }`}
            >
              {historyCount > 0 ? `History (${historyCount})` : "History"}
            </button>
          ) : null}

          <button
            type="button"
            aria-expanded={activePanel === "themes"}
            aria-controls={activePanel === "themes" ? "rwby-themes-dialog" : undefined}
            onClick={() => onTogglePanel("themes")}
            className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
              activePanel === "themes"
                ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
            }`}
          >
            Themes
          </button>

          <button
            type="button"
            aria-expanded={activePanel === "settings"}
            aria-controls={activePanel === "settings" ? "rwby-settings-dialog" : undefined}
            onClick={() => onTogglePanel("settings")}
            className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
              activePanel === "settings"
                ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
            }`}
          >
            Settings
          </button>
        </div>
      </div>
    </header>
  );
}
