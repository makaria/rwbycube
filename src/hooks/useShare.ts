import { useCallback, useEffect, useRef, useState } from "react";
import { shareContent, type ShareOutcome, type SharePayload } from "../libs/share.ts";

export function useShare(options: { resetMs?: number; preferNativeShare?: boolean } = {}) {
  const resetMs = options.resetMs ?? 1800;
  const preferNativeShare = options.preferNativeShare ?? true;

  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const share = useCallback(
    async (payload: string | SharePayload): Promise<ShareOutcome> => {
      const outcome = await shareContent(payload, preferNativeShare);
      if (outcome === "copied") {
        setCopied(true);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), resetMs);
      }
      return outcome;
    },
    [preferNativeShare, resetMs],
  );

  return { copied, share };
}
