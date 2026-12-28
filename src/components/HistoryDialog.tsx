import { useEffect, useId, useRef, useState } from "react";
import { useInlineDeleteConfirm } from "../hooks/useInlineDeleteConfirm.ts";
import { formatDurationMs } from "../libs/format.ts";
import {
  computeSolveStats,
  type PersistedSolveRecord,
  type UnreadableHistoryEntry,
} from "../libs/solveHistory.ts";
import PanelSurface from "./PanelSurface.tsx";

interface HistoryDialogProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  onClose: () => void;
  records: readonly PersistedSolveRecord[];
  unreadableRecords?: readonly UnreadableHistoryEntry[];
  onReplayRecord: (record: PersistedSolveRecord) => void;
  onShareRecord: (record: PersistedSolveRecord) => void;
  onDeleteRecord: (record: PersistedSolveRecord) => void;
  onDeleteUnreadable?: (id: number) => void;
  onClearHistory: () => void;
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default function HistoryDialog({
  open,
  variant = "sheet",
  onClose,
  records,
  unreadableRecords = [],
  onReplayRecord,
  onShareRecord,
  onDeleteRecord,
  onDeleteUnreadable,
  onClearHistory,
}: HistoryDialogProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const headingId = useId();
  const confirmClearRef = useRef<HTMLButtonElement | null>(null);
  const clearTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasConfirmingRef = useRef(false);
  const stats = computeSolveStats(records);

  const {
    confirmDeleteId,
    setConfirmDeleteId,
    confirmRef: confirmDeleteRef,
    clearAfterDelete,
    setTriggerRef,
  } = useInlineDeleteConfirm<string>();

  useEffect(() => {
    if (!open) {
      setConfirmingClear(false);
      setConfirmDeleteId(null);
    }
  }, [open, setConfirmDeleteId]);

  useEffect(() => {
    if (confirmingClear) {
      confirmClearRef.current?.focus();
    } else if (wasConfirmingRef.current) {
      clearTriggerRef.current?.focus();
    }
    wasConfirmingRef.current = confirmingClear;
  }, [confirmingClear]);

  const totalItems = records.length + unreadableRecords.length;

  return (
    <PanelSurface
      open={open}
      variant={variant}
      id="rwby-history-dialog"
      title={`Solve History (${stats.totalSolves})`}
      onClose={onClose}
      size="lg"
    >
      <div
        className="flex flex-col gap-3"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          if (confirmDeleteId !== null) {
            e.preventDefault();
            e.stopPropagation();
            setConfirmDeleteId(null);
          } else if (confirmingClear) {
            e.preventDefault();
            e.stopPropagation();
            setConfirmingClear(false);
          }
        }}
      >
        <dl className="grid grid-cols-4 gap-1.5 rounded-xl bg-black/[0.03] p-2.5 text-center dark:bg-white/[0.04]">
          <div>
            <dt className="text-[10px] opacity-65">PB</dt>
            <dd className="font-mono text-sm font-bold">
              {stats.pbMs !== null ? formatDurationMs(stats.pbMs) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] opacity-65">Ao5</dt>
            <dd className="font-mono text-sm font-bold">
              {stats.ao5Ms !== null ? formatDurationMs(stats.ao5Ms) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] opacity-65">Ao12</dt>
            <dd className="font-mono text-sm font-bold">
              {stats.ao12Ms !== null ? formatDurationMs(stats.ao12Ms) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] opacity-65">Avg TPS</dt>
            <dd className="font-mono text-sm font-bold">
              {stats.averageTps !== null ? stats.averageTps.toFixed(1) : "—"}
            </dd>
          </div>
        </dl>

        {/* Fixed h-8 header so toggling Confirm never shifts dialog height */}
        <div className="flex h-8 items-center justify-between gap-2 text-xs">
          <h3 id={headingId} className="shrink-0 font-semibold tracking-wide uppercase opacity-65">
            Recent Solves
          </h3>
          {totalItems > 0 && !confirmingClear ? (
            <button
              ref={clearTriggerRef}
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md px-2 text-[11px] font-medium whitespace-nowrap opacity-75 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
            >
              Clear All
            </button>
          ) : null}
          {totalItems > 0 && confirmingClear ? (
            <div role="group" aria-label="Confirm clear all" className="flex shrink-0 items-center gap-1.5">
              <button
                ref={confirmClearRef}
                type="button"
                onClick={() => {
                  setConfirmingClear(false);
                  onClearHistory();
                }}
                className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md bg-red-600 px-2 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-red-700"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md px-2 text-[11px] font-medium whitespace-nowrap opacity-75 hover:bg-black/5 dark:hover:bg-white/10"
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>

        {totalItems === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 py-8 text-center text-sm opacity-65 dark:border-white/15">
            Scramble and solve the cube to record your times and TPS.
          </p>
        ) : (
          <ul aria-labelledby={headingId} className="flex flex-col gap-2">
            {records.map((rec, idx) => {
              const rowKey = `rec:${rec.id}`;
              const isConfirming = confirmDeleteId === rowKey;
              return (
                <li
                  key={rec.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2.5 text-sm dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs opacity-50">#{records.length - idx}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatDurationMs(rec.totalMs)}
                      </span>
                      {rec.assisted ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-700 dark:text-amber-300">
                          Assisted
                        </span>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[11px] opacity-55">
                      {DATE_FORMAT.format(rec.completedAt)}
                    </span>
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="min-w-0 truncate text-xs opacity-65 tabular-nums">
                      {rec.moveCount} moves · {rec.tps.toFixed(1)} TPS
                    </div>

                    <div className="flex h-8 shrink-0 items-center gap-1">
                      {isConfirming ? (
                        <>
                          <button
                            ref={confirmDeleteRef}
                            type="button"
                            onClick={() => {
                              clearAfterDelete();
                              onDeleteRecord(rec);
                            }}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border border-red-500/40 bg-red-500/15 px-2 text-xs font-semibold text-red-700 hover:bg-red-500/25 dark:text-red-300"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs font-medium opacity-75 hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onReplayRecord(rec);
                              if (variant !== "sidebar") onClose();
                            }}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border border-black/10 px-2 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                          >
                            Replay
                          </button>
                          <button
                            type="button"
                            onClick={() => onShareRecord(rec)}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border border-black/10 px-2 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                          >
                            Share
                          </button>
                          <button
                            ref={setTriggerRef(rowKey)}
                            type="button"
                            aria-label={`Delete solve #${records.length - idx}`}
                            onClick={() => setConfirmDeleteId(rowKey)}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs font-medium opacity-65 transition hover:text-red-600 hover:opacity-100 dark:hover:text-red-400"
                          >
                            Del
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}

            {unreadableRecords.map((entry) => (
              <li
                key={`bad:${entry.id}`}
                className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1 opacity-80">
                  <div className="font-semibold">Corrupted entry</div>
                  <div className="truncate font-mono text-[11px] opacity-70">
                    Saved {DATE_FORMAT.format(entry.playedAt)}
                  </div>
                </div>
                {onDeleteUnreadable ? (
                  <button
                    type="button"
                    onClick={() => onDeleteUnreadable(entry.id)}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs font-medium text-red-700 hover:bg-red-500/15 dark:text-red-300"
                  >
                    Delete
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </PanelSurface>
  );
}
