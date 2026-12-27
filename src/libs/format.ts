/**
 * Formats milliseconds as `M:SS.cc` (or `SS.cc` under 1 minute) for speedcubing timers.
 */
export function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const centiseconds = Math.floor((safe % 1000) / 10);
  const totalSec = Math.floor(safe / 1000);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const csStr = String(centiseconds).padStart(2, "0");
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, "0")}.${csStr}`;
  }
  return `${secs}.${csStr}s`;
}
