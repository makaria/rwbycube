import { useSyncExternalStore } from "react";
import {
  dismissRestoreIssues,
  getRestoreIssues,
  subscribeRestoreIssues,
} from "../libs/restoreNotice.ts";

/**
 * Non-blocking prompt shown when persisted local data failed to parse on restore.
 * Invalid data is excluded from app state while raw storage remains untouched.
 */
export default function DataRestoreNotice() {
  const issues = useSyncExternalStore(subscribeRestoreIssues, getRestoreIssues, getRestoreIssues);
  if (issues.length === 0) return null;

  return (
    <div
      role="alert"
      className="pointer-events-auto absolute inset-x-3 top-16 z-30 mx-auto flex max-w-md items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-md sm:inset-x-auto sm:top-16 sm:right-4"
    >
      <div className="min-w-0">
        <p className="font-semibold">Some saved data could not be restored</p>
        <p className="mt-0.5 leading-snug opacity-80">
          Corrupted entries were skipped while keeping raw storage intact.
        </p>
      </div>
      <button
        type="button"
        onClick={dismissRestoreIssues}
        className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
      >
        Dismiss
      </button>
    </div>
  );
}
