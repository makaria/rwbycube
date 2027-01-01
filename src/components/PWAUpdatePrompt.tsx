import { useSyncExternalStore } from "react";
import {
  applyPWAUpdate,
  dismissPWAUpdate,
  getPWAUpdateSnapshot,
  subscribePWAUpdate,
} from "../libs/pwa.ts";

/**
 * Floating banner shown when a new Service Worker revision is installed and waiting.
 * Subscribes independently so App never re-renders on SW lifecycle transitions.
 */
export default function PWAUpdatePrompt() {
  const { updateAvailable, updating } = useSyncExternalStore(
    subscribePWAUpdate,
    getPWAUpdateSnapshot,
    getPWAUpdateSnapshot,
  );

  if (!updateAvailable && !updating) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto absolute top-16 right-16 left-3 z-30 flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/85 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-md sm:right-4 sm:left-auto dark:border-white/15 dark:bg-zinc-900/85"
    >
      <div className="min-w-0">
        <p className="font-semibold">Update available</p>
        <p className="mt-0.5 leading-snug opacity-75">Reload to use the latest version.</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={updating}
          onClick={dismissPWAUpdate}
          className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium opacity-75 transition hover:bg-black/5 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/10"
        >
          Later
        </button>
        <button
          type="button"
          disabled={updating}
          onClick={applyPWAUpdate}
          className="cursor-pointer rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          {updating ? "Updating…" : "Reload"}
        </button>
      </div>
    </div>
  );
}
