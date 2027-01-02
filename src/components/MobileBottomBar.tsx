export interface MobileBottomBarProps {
  storageAvailable: boolean;
  historyCount: number;
  canShare: boolean;
  shareCopied: boolean;
  activeSheet: "themes" | "history" | "settings" | null;
  onShare: () => void;
  onOpenHistory: () => void;
  onOpenThemes: () => void;
  onOpenSettings: () => void;
}

/**
 * Mobile-only (< lg) bottom navigation bar docked to the bottom edge outside the 3D stage,
 * absorbing safe-area insets and ordered: Share · History · Themes · Settings.
 */
export default function MobileBottomBar({
  storageAvailable,
  historyCount,
  canShare,
  shareCopied,
  activeSheet,
  onShare,
  onOpenHistory,
  onOpenThemes,
  onOpenSettings,
}: MobileBottomBarProps) {
  const historyActive = activeSheet === "history";
  const themesActive = activeSheet === "themes";
  const settingsActive = activeSheet === "settings";

  return (
    <nav
      aria-label="Primary navigation"
      className="z-10 shrink-0 touch-manipulation border-t border-black/10 bg-white/80 pt-1.5 pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.375rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] backdrop-blur-md lg:hidden dark:border-white/15 dark:bg-zinc-900/80"
    >
      <div className="mx-auto flex w-full max-w-lg items-center justify-around gap-1">
      <button
        type="button"
        disabled={!canShare}
        onClick={onShare}
        className="flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium opacity-80 transition active:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:active:bg-white/10"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-75">
          <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .792l6.733 3.367a2.5 2.5 0 11-.671 1.341l-6.733-3.367a2.5 2.5 0 110-3.475l6.733-3.366A2.52 2.52 0 0113 4.5z" />
        </svg>
        <span>{shareCopied ? "Copied!" : "Share"}</span>
      </button>

      {storageAvailable ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={historyActive}
          aria-controls={historyActive ? "rwby-history-dialog" : undefined}
          onClick={onOpenHistory}
          className={`flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
            historyActive
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : "opacity-80 active:bg-black/5 dark:active:bg-white/10"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 opacity-75"
          >
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z"
              clipRule="evenodd"
            />
          </svg>
          <span>{historyCount > 0 ? `History (${historyCount})` : "History"}</span>
        </button>
      ) : null}

      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={themesActive}
        aria-controls={themesActive ? "rwby-themes-dialog" : undefined}
        onClick={onOpenThemes}
        className={`flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
          themesActive
            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            : "opacity-80 active:bg-black/5 dark:active:bg-white/10"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-75">
          <path
            fillRule="evenodd"
            d="M4.25 2A2.25 2.25 0 002 4.25v2.5A2.25 2.25 0 004.25 9h2.5A2.25 2.25 0 009 6.75v-2.5A2.25 2.25 0 006.75 2h-2.5zm0 9A2.25 2.25 0 002 13.25v2.5A2.25 2.25 0 004.25 18h2.5A2.25 2.25 0 009 15.75v-2.5A2.25 2.25 0 006.75 11h-2.5zm9-9A2.25 2.25 0 0011 4.25v2.5A2.25 2.25 0 0013.25 9h2.5A2.25 2.25 0 0018 6.75v-2.5A2.25 2.25 0 0015.75 2h-2.5zm0 9A2.25 2.25 0 0011 13.25v2.5A2.25 2.25 0 0013.25 18h2.5A2.25 2.25 0 0018 15.75v-2.5A2.25 2.25 0 0015.75 11h-2.5z"
            clipRule="evenodd"
          />
        </svg>
        <span>Themes</span>
      </button>

      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={settingsActive}
        aria-controls={settingsActive ? "rwby-settings-dialog" : undefined}
        onClick={onOpenSettings}
        className={`flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
          settingsActive
            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            : "opacity-80 active:bg-black/5 dark:active:bg-white/10"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-75">
          <path
            fillRule="evenodd"
            d="M7.84 1.804A1 1 0 018.82 1h2.36a1 1 0 01.98.804l.331 1.652a6.993 6.993 0 011.929 1.115l1.598-.54a1 1 0 011.186.447l1.18 2.044a1 1 0 01-.205 1.251l-1.267 1.113a7.047 7.047 0 010 2.228l1.267 1.113a1 1 0 01.206 1.25l-1.18 2.045a1 1 0 01-1.187.447l-1.598-.54a6.993 6.993 0 01-1.929 1.115l-.33 1.652a1 1 0 01-.98.804H8.82a1 1 0 01-.98-.804l-.331-1.652a6.993 6.993 0 01-1.929-1.115l-1.598.54a1 1 0 01-1.186-.447l-1.18-2.044a1 1 0 01.205-1.251l1.267-1.114a7.05 7.05 0 010-2.227L1.821 7.773a1 1 0 01-.206-1.25l1.18-2.045a1 1 0 011.187-.447l1.598.54A6.993 6.993 0 017.51 3.456l.33-1.652zM10 13a3 3 0 100-6 3 3 0 000 6z"
            clipRule="evenodd"
          />
        </svg>
        <span>Settings</span>
      </button>
      </div>
    </nav>
  );
}
