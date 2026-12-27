import { useEffect, useRef } from "react";
import { formatDurationMs } from "../libs/format.ts";
import { computeSolveStats, type SolveRecord } from "../libs/solveHistory.ts";

interface HistoryDialogProps {
  open: boolean;
  onClose: () => void;
  records: readonly SolveRecord[];
  onReplayRecord: (record: SolveRecord) => void;
  onShareRecord: (record: SolveRecord) => void;
  onClearHistory: () => void;
}

export default function HistoryDialog({
  open,
  onClose,
  records,
  onReplayRecord,
  onShareRecord,
  onClearHistory,
}: HistoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stats = computeSolveStats(records);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.setAttribute("closedby", "any");
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="history-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="rwby-dialog w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-black/15 bg-white p-0 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex items-center justify-between border-b border-black/10 px-5 py-3.5 dark:border-white/10">
        <h2 id="history-title" className="text-base font-semibold">
          Solve History ({stats.totalSolves})
        </h2>
        <div className="flex items-center gap-2">
          {records.length > 0 ? (
            <button
              type="button"
              onClick={onClearHistory}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm font-medium opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            Done
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 border-b border-black/10 bg-black/[0.02] px-5 py-3 text-center dark:border-white/10 dark:bg-white/[0.02]">
        <div>
          <div className="text-[11px] opacity-65">PB</div>
          <div className="font-mono text-sm font-semibold">
            {stats.pbMs !== null ? formatDurationMs(stats.pbMs) : "—"}
          </div>
        </div>
        <div>
          <div className="text-[11px] opacity-65">Ao5</div>
          <div className="font-mono text-sm font-semibold">
            {stats.ao5Ms !== null ? formatDurationMs(stats.ao5Ms) : "—"}
          </div>
        </div>
        <div>
          <div className="text-[11px] opacity-65">Ao12</div>
          <div className="font-mono text-sm font-semibold">
            {stats.ao12Ms !== null ? formatDurationMs(stats.ao12Ms) : "—"}
          </div>
        </div>
        <div>
          <div className="text-[11px] opacity-65">Avg TPS</div>
          <div className="font-mono text-sm font-semibold">
            {stats.averageTps !== null ? stats.averageTps.toFixed(1) : "—"}
          </div>
        </div>
      </div>

      <div className="max-h-80 overflow-y-auto p-4">
        {records.length === 0 ? (
          <p className="py-8 text-center text-sm opacity-65">
            Scramble and solve the cube to record your times and TPS.
          </p>
        ) : (
          <ul className="space-y-2">
            {records.map((rec, idx) => (
              <li
                key={rec.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs opacity-50">#{records.length - idx}</span>
                    <span className="font-mono font-semibold">{formatDurationMs(rec.totalMs)}</span>
                    {rec.assisted ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Assisted
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs opacity-65">
                    {rec.moveCount} moves · {rec.tps.toFixed(1)} TPS
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onReplayRecord(rec);
                      onClose();
                    }}
                    className="rounded-lg border border-black/10 px-2.5 py-1 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareRecord(rec)}
                    className="rounded-lg border border-black/10 px-2.5 py-1 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Share
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
