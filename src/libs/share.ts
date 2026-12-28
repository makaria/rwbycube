import { computeTps } from "../engine/session.ts";
import type { TimelineEntry } from "../engine/timeline.ts";
import type { Move } from "../engine/types.ts";
import { formatDurationMs } from "./format.ts";

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

export type ShareOutcome = "shared" | "copied" | "aborted" | "failed";

const HTTP_URL_RE = /^https?:\/\//i;

/**
 * Splits a string or structured payload into `navigator.share` data and plain-text clipboard fallback.
 * Non-HTTP URLs (e.g. `file://`) are kept in `clipboardText` but omitted from `shareData.url`.
 */
export function parseSharePayload(raw: string | SharePayload): {
  shareData: ShareData;
  clipboardText: string;
} {
  if (typeof raw === "string") {
    const lines = raw.split("\n");
    const lastLine = lines[lines.length - 1]?.trim() ?? "";
    if (HTTP_URL_RE.test(lastLine)) {
      const text = lines.slice(0, -1).join("\n").trim();
      return {
        shareData: text ? { text: raw } : { url: lastLine },
        clipboardText: raw,
      };
    }
    return {
      shareData: { text: raw },
      clipboardText: raw,
    };
  }

  const clipboardText = [raw.text, raw.url].filter(Boolean).join("\n").trim();
  const shareData: ShareData = {};
  if (raw.title) shareData.title = raw.title;
  if (raw.text) shareData.text = raw.text;
  if (raw.url && HTTP_URL_RE.test(raw.url)) {
    shareData.url = raw.url;
  }
  return { shareData, clipboardText };
}

/**
 * Invokes `navigator.share` when `preferNativeShare` is enabled and supported,
 * falling back to `navigator.clipboard.writeText` (except on user `AbortError`).
 */
export async function shareContent(
  raw: string | SharePayload,
  preferNativeShare: boolean,
): Promise<ShareOutcome> {
  const { shareData, clipboardText } = parseSharePayload(raw);

  if (
    preferNativeShare &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      if (typeof navigator.canShare !== "function" || navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return "shared";
      }
    } catch (err) {
      if ((err as { name?: string } | null)?.name === "AbortError") {
        return "aborted";
      }
    }
  }

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(clipboardText);
      return "copied";
    }
  } catch {
    // Clipboard unavailable
  }
  return "failed";
}

export function formatSolveSharePayload(params: {
  scramble: readonly Move[];
  entries: readonly TimelineEntry[];
  totalMs: number;
  assisted: boolean;
  solved: boolean;
  url: string;
}): SharePayload {
  const moves = params.entries.length;
  const tps = computeTps(moves, params.totalMs);
  const tpsPart = tps > 0 ? ` · ${tps.toFixed(1)} TPS` : "";

  if (params.solved && params.totalMs > 0) {
    const assistedTag = params.assisted ? " (Assisted)" : "";
    return {
      title: "RWBY Cube",
      text: `RWBY Cube — Solved in ${formatDurationMs(params.totalMs)} (${moves} moves${tpsPart})${assistedTag}`,
      url: params.url,
    };
  }

  return {
    title: "RWBY Cube",
    text: `RWBY Cube — ${params.scramble.length}-move scramble · ${moves} moves`,
    url: params.url,
  };
}
