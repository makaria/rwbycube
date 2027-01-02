import {
  computeTps,
  decodeSolveShare,
  encodeSolveShare,
  type SolveSession,
  type TimelineEntry,
  type Move,
} from "../engine/index.ts";
import {
  BUILT_IN_THEMES,
  CUBE_FACES,
  RWBY_DEFAULT_THEME,
  applyThemeOverrides,
  type CubeTheme,
  type CubeThemeOverrides,
  type ThemeStore,
} from "../themes/index.ts";
import { formatDurationMs } from "./format.ts";

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

export type ShareOutcome = "shared" | "copied" | "aborted" | "failed";

export interface InitialShareResult {
  readonly session: SolveSession | null;
  readonly themeOverride: CubeTheme | null;
  readonly error: string | null;
}

export const SHARE_PRESET_IDS: readonly string[] = BUILT_IN_THEMES.map((t) => t.id);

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

export function encodeSolveShareCode(params: {
  scramble: readonly Move[];
  entries: readonly TimelineEntry[];
  totalMs: number;
  assisted: boolean;
  theme: CubeTheme;
}): string {
  return encodeSolveShare({
    scramble: params.scramble,
    entries: params.entries,
    totalMs: params.totalMs,
    assisted: params.assisted,
    theme: params.theme,
    presetIds: SHARE_PRESET_IDS,
  });
}

/**
 * Synchronously parses `?r=` share payloads from the URL query string before mounting
 * `CubeViewport` so shared preset/custom themes render on the first frame.
 */
export function readInitialShareFromUrl(
  themeStore: ThemeStore,
  search: string = typeof window !== "undefined" ? window.location.search : "",
): InitialShareResult {
  if (!search) {
    return { session: null, themeOverride: null, error: null };
  }
  const params = new URLSearchParams(search);
  const encoded = params.get("r");
  if (!encoded) return { session: null, themeOverride: null, error: null };

  try {
    const decoded = decodeSolveShare(encoded, SHARE_PRESET_IDS);
    let themeOverride: CubeTheme | null = null;
    if (decoded.customColors) {
      const overrides: CubeThemeOverrides = {};
      for (const face of CUBE_FACES) {
        overrides[face] = { color: decoded.customColors[face] };
      }
      themeOverride = applyThemeOverrides(RWBY_DEFAULT_THEME, overrides, {
        id: "shared-custom",
        name: "Shared Theme",
      });
    } else if (decoded.themeId) {
      themeOverride = themeStore.getThemeById(decoded.themeId) ?? null;
    }

    const session: SolveSession = {
      scramble: decoded.scramble,
      entries: decoded.entries,
      cursor: 0,
      phase: "idle",
      assisted: decoded.assisted,
      totalMs: decoded.totalMs,
    };
    return { session, themeOverride, error: null };
  } catch (err) {
    return {
      session: null,
      themeOverride: null,
      error: err instanceof Error ? err.message : "Invalid share link",
    };
  }
}
