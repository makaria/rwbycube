import { useState } from "react";
import { formatDurationMs } from "../libs/format.ts";

export interface SolvedBannerProps {
  visible: boolean;
  dismissKey: string;
  totalMs: number;
  moveCount: number;
  tps: number;
  assisted: boolean;
  shareCopied: boolean;
  onRetry: () => void;
  onShare: () => void;
  onNewGame: () => void;
}

/**
 * Floating post-solve summary banner (modeled after `../Aha`'s `GameOverBanner`)
 * with dismiss `✕`, live-region announcement, Retry, Share, and New Game CTAs.
 */
export default function SolvedBanner({
  visible,
  dismissKey,
  totalMs,
  moveCount,
  tps,
  assisted,
  shareCopied,
  onRetry,
  onShare,
  onNewGame,
}: SolvedBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (!visible && dismissedKey !== null) {
    setDismissedKey(null);
  }

  const showBanner = visible && dismissedKey !== dismissKey;
  const formattedTime = formatDurationMs(totalMs);
  const tpsText = tps > 0 ? ` · ${tps.toFixed(1)} TPS` : "";
  const moveLabel = moveCount === 1 ? "move" : "moves";
  const announcement = showBanner
    ? `Cube solved in ${formattedTime} with ${moveCount} ${moveLabel}${assisted ? ", assisted" : ""}.`
    : "";

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      {showBanner ? (
        <div
          data-solved-banner=""
          className="pointer-events-auto relative flex w-full max-w-lg flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-50/95 py-3 pr-10 pl-4 text-xs text-emerald-950 shadow-lg backdrop-blur-md dark:border-emerald-400/30 dark:bg-emerald-950/90 dark:text-emerald-50"
        >
          <button
            type="button"
            onClick={() => setDismissedKey(dismissKey)}
            aria-label="Dismiss solved banner"
            className="absolute top-1.5 right-1.5 inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg text-xs opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            ✕
          </button>

          <div className="pr-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-800 dark:text-emerald-200">
              <span>Solved!</span>
              {assisted ? (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  Assisted
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 font-mono text-[11px] opacity-85 tabular-nums">
              {formattedTime} · {moveCount} {moveLabel}{tpsText}
            </p>
          </div>

          <div
            role="group"
            aria-label="Post-solve actions"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={onRetry}
              className="min-h-8 cursor-pointer rounded-xl border border-black/15 bg-white/75 px-2.5 py-1 text-xs font-medium transition hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onShare}
              className="inline-grid min-h-8 cursor-pointer place-items-center rounded-xl border border-black/15 bg-white/75 px-2.5 py-1 text-xs font-medium transition hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15"
            >
              <span
                aria-hidden={shareCopied}
                className={`col-start-1 row-start-1 whitespace-nowrap ${shareCopied ? "invisible" : ""}`}
              >
                Share
              </span>
              <span
                aria-hidden={!shareCopied}
                className={`col-start-1 row-start-1 whitespace-nowrap ${shareCopied ? "" : "invisible"}`}
              >
                Copied!
              </span>
            </button>
            <button
              type="button"
              onClick={onNewGame}
              className="min-h-8 cursor-pointer rounded-xl bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-95"
            >
              New Game
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
