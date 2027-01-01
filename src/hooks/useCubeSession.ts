import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  SolverClient,
  applyMoves,
  computeReplayTurnMs,
  computeSessionState,
  computeTps,
  createFreshSession,
  createSolvedCube,
  decodeSolveShare,
  encodeSolveShare,
  generateScramble,
  invertMove,
  isSolved,
  parseMoveSequence,
  recordMove,
  scaleGapMs,
  stepCursor,
  type Move,
  type ReplayMode,
  type SolveSession,
} from "../engine/index.ts";
import { playSolvedChime, playTurnClick, vibrate } from "../libs/audio.ts";
import { createCubePersistence } from "../libs/cubePersistence.ts";
import { formatDurationMs } from "../libs/format.ts";
import { formatSolveSharePayload } from "../libs/share.ts";
import {
  MOVE_SHORTCUT_TARGET,
  buildShortcutLookup,
  eventToShortcutCombo,
  type FaceMoveShortcutId,
} from "../libs/shortcuts.ts";
import type { PersistedSolveRecord, UnreadableHistoryEntry } from "../libs/solveHistory.ts";
import type { JsonStore } from "../libs/store.ts";
import type { ViewerPrefs } from "../libs/viewerPrefs.ts";
import type { CommitMeta, CubeViewport } from "../scene/index.ts";
import {
  CUBE_FACES,
  RWBY_DEFAULT_THEME,
  applyThemeOverrides,
  themeHasImages,
  type CubeTheme,
  type CubeThemeOverrides,
  type ThemeStore,
} from "../themes/index.ts";
import { useShare } from "./useShare.ts";

const cubePersistence = createCubePersistence();

export interface InitialShareResult {
  readonly session: SolveSession | null;
  readonly themeOverride: CubeTheme | null;
  readonly error: string | null;
}

export function readInitialShareFromUrl(themeStore: ThemeStore): InitialShareResult {
  if (typeof window === "undefined") {
    return { session: null, themeOverride: null, error: null };
  }
  const params = new URLSearchParams(window.location.search);
  const encoded = params.get("r");
  if (!encoded) return { session: null, themeOverride: null, error: null };

  try {
    const decoded = decodeSolveShare(encoded);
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

export interface UseCubeSessionOptions {
  stageRef: RefObject<HTMLElement | null>;
  timerSpanRef: RefObject<HTMLSpanElement | null>;
  themeStore: ThemeStore;
  viewerPrefsStore: JsonStore<ViewerPrefs>;
  activeTheme: CubeTheme;
  displayedTheme: CubeTheme;
  prefs: ViewerPrefs;
  keyboardBlocked: boolean;
  overlayInsetPx?: number;
  initialShare: InitialShareResult;
}

/**
 * Headless session controller owning `CubeViewport`, `SolverClient`, WCA timer RAF,
 * replay playback, IndexedDB persistence, URL sharing, and keyboard shortcuts.
 */
export function useCubeSession({
  stageRef,
  timerSpanRef,
  themeStore,
  viewerPrefsStore,
  activeTheme,
  displayedTheme,
  prefs,
  keyboardBlocked,
  overlayInsetPx = 0,
  initialShare,
}: UseCubeSessionOptions) {
  const [history, setHistory] = useState<PersistedSolveRecord[]>([]);
  const [unreadableHistory, setUnreadableHistory] = useState<UnreadableHistoryEntry[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [session, setSession] = useState<SolveSession>(
    () => initialShare.session ?? createFreshSession(),
  );
  const [shareError, setShareError] = useState<string | null>(() => initialShare.error);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [animating, setAnimating] = useState(false);

  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayMode, setReplayMode] = useState<ReplayMode>("smart");
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [pausedNoticeMs, setPausedNoticeMs] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<Move | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [customScrambleMoves, setCustomScrambleMoves] = useState<Move[] | null>(null);
  const [solveCount, setSolveCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const { copied: shareCopied, share: invokeShare } = useShare({ preferNativeShare: true });

  const viewportRef = useRef<CubeViewport | null>(null);
  const solverClientRef = useRef<SolverClient | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const activeThemeRef = useRef(activeTheme);
  activeThemeRef.current = activeTheme;
  const displayedThemeRef = useRef(displayedTheme);
  displayedThemeRef.current = displayedTheme;
  const overlayInsetPxRef = useRef(overlayInsetPx);
  overlayInsetPxRef.current = overlayInsetPx;
  const soundEnabledRef = useRef(prefs.soundEnabled);
  soundEnabledRef.current = prefs.soundEnabled;
  const keyboardShortcutsRef = useRef(prefs.keyboardShortcuts);
  keyboardShortcutsRef.current = prefs.keyboardShortcuts;
  const shortcutLookup = useMemo(() => buildShortcutLookup(prefs.shortcuts), [prefs.shortcuts]);
  const shortcutLookupRef = useRef(shortcutLookup);
  shortcutLookupRef.current = shortcutLookup;
  const pictureModeRef = useRef(prefs.pictureMode);
  pictureModeRef.current = prefs.pictureMode;
  const scrambleLengthRef = useRef(prefs.scrambleLength);
  scrambleLengthRef.current = prefs.scrambleLength;
  const customScrambleRef = useRef<Move[] | null>(customScrambleMoves);
  customScrambleRef.current = customScrambleMoves;
  const preCustomSessionRef = useRef<SolveSession | null>(null);

  const solveStartPerfRef = useRef<number | null>(null);
  const autoSolvingRef = useRef(false);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrationDoneRef = useRef(false);
  const userTouchedSessionRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2200);
  }, []);

  // Enable ReplayBar only for replays (not scramble-only challenges)
  useEffect(() => {
    if (initialShare.session !== null) {
      if (initialShare.session.entries.length > 0) {
        if (!viewerPrefsStore.get().showReplayBar) {
          viewerPrefsStore.set({ ...viewerPrefsStore.get(), showReplayBar: true });
        }
      } else {
        showToast("Loaded shared challenge — twist to start!");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate history, storage availability, and active session from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    const hasSharedUrl = initialShare.session !== null;

    void (async () => {
      const available = await cubePersistence.isAvailable();
      if (cancelled) return;
      setStorageAvailable(available);

      if (!available) {
        hydrationDoneRef.current = true;
        return;
      }

      const [loadedHistory, restoredSession] = await Promise.all([
        cubePersistence.loadHistory(),
        hasSharedUrl ? Promise.resolve(null) : cubePersistence.loadActiveSession(),
      ]);
      if (cancelled) return;

      setHistory(loadedHistory.entries);
      setUnreadableHistory(loadedHistory.unreadable);

      if (restoredSession && !userTouchedSessionRef.current) {
        const nextSession: SolveSession = {
          scramble: restoredSession.scramble,
          entries: restoredSession.entries,
          cursor: restoredSession.cursor,
          phase: restoredSession.phase,
          assisted: restoredSession.assisted,
          totalMs: restoredSession.totalMs,
        };
        sessionRef.current = nextSession;
        setSession(nextSession);
        if (restoredSession.phase === "solving" && restoredSession.totalMs > 0) {
          solveStartPerfRef.current = performance.now() - restoredSession.totalMs;
        }
        viewportRef.current?.resetCube(
          computeSessionState(
            restoredSession.scramble,
            restoredSession.entries,
            restoredSession.cursor,
          ),
        );
      }

      hydrationDoneRef.current = true;
    })();

    return () => {
      cancelled = true;
    };
  }, [initialShare.session]);

  // Persist active session snapshot to IndexedDB whenever session changes
  useEffect(() => {
    const isSharedReplay =
      initialShare.session !== null && initialShare.session.entries.length > 0;
    if (!hydrationDoneRef.current || !storageAvailable || isSharedReplay) {
      return;
    }
    if (session.scramble.length === 0 && session.entries.length === 0) {
      void cubePersistence.saveActiveSession(null);
      return;
    }
    void cubePersistence.saveActiveSession({
      scramble: session.scramble,
      entries: session.entries,
      cursor: session.cursor,
      phase: session.phase,
      assisted: session.assisted,
      totalMs: session.totalMs,
    });
  }, [session, storageAvailable, initialShare.session]);

  const handleViewportCommit = useCallback(
    (nextState: ReturnType<typeof createSolvedCube>, move: Move | null, meta?: CommitMeta) => {
      const vp = viewportRef.current;
      setAnimating(vp ? vp.isAnimating() : false);

      if (move === null || meta?.intent === "silent") {
        return;
      }

      if (meta?.intent === "autosolve") {
        if (soundEnabledRef.current) {
          playTurnClick(meta.intensity);
        }
        if (meta.batchRemaining === 0) {
          autoSolvingRef.current = false;
          const totalAutoMoves = meta.batchTotal ?? 0;
          const fresh = createFreshSession();
          sessionRef.current = fresh;
          setSession(fresh);
          setHintMove(null);
          solveStartPerfRef.current = null;
          vp?.triggerSolveBurst(activeThemeRef.current);
          if (soundEnabledRef.current) {
            playSolvedChime();
          }
          showToast(`Auto-solved in ${totalAutoMoves} moves (not saved to history)`);
        }
        return;
      }

      if (soundEnabledRef.current) {
        playTurnClick(meta?.intensity);
      }
      if (meta?.source === "drag") {
        vibrate(10);
      }

      if (customScrambleRef.current !== null) {
        if (customScrambleRef.current.length >= 255) {
          vp?.resetCube(applyMoves(createSolvedCube(), customScrambleRef.current));
          showToast("Maximum 255 scramble moves reached");
          return;
        }
        const nextMoves = [...customScrambleRef.current, move];
        customScrambleRef.current = nextMoves;
        setCustomScrambleMoves(nextMoves);
        return;
      }

      const cur = sessionRef.current;
      userTouchedSessionRef.current = true;
      let elapsedMs = 0;
      if (cur.entries.length === 0 || cur.cursor === 0) {
        solveStartPerfRef.current = performance.now();
        elapsedMs = 0;
      } else if (solveStartPerfRef.current !== null) {
        elapsedMs = performance.now() - solveStartPerfRef.current;
      }

      const markAssisted = meta?.source === "program";
      const updated = recordMove(cur, move, elapsedMs, {
        dragMs: meta?.dragMs,
        markAssisted,
        solveCheckMode: pictureModeRef.current ? "picture" : "color",
      });
      sessionRef.current = updated;
      setSession(updated);
      setHintMove(null);

      if (updated.phase === "solved" && cur.phase !== "solved") {
        setSolveCount((c) => c + 1);
        vp?.triggerSolveBurst(activeThemeRef.current);
        if (soundEnabledRef.current) {
          playSolvedChime();
        }
        if (!pictureModeRef.current) {
          const shouldAutoAlign =
            activeThemeRef.current.autoAlignCenters ?? themeHasImages(activeThemeRef.current);
          if (shouldAutoAlign && !isSolved(nextState, "picture")) {
            vp?.alignCentersSmoothly();
          }
        }
        void cubePersistence
          .recordSolve({
            totalMs: updated.totalMs,
            moveCount: updated.entries.length,
            assisted: updated.assisted,
            themeId: activeThemeRef.current.id,
            scramble: updated.scramble,
            entries: updated.entries,
          })
          .then((saved) => {
            if (saved) {
              setHistory((prev) => [saved, ...prev].slice(0, 100));
            }
          });
      }
    },
    [showToast],
  );

  // Mount Three.js viewport asynchronously after first paint and persistent solver worker once
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    let cancelled = false;
    let frameId: number | null = null;
    let mountedViewport: CubeViewport | null = null;

    const solver = new SolverClient();
    solverClientRef.current = solver;

    frameId = requestAnimationFrame(() => {
      frameId = null;
      void (async () => {
        try {
          const { CubeViewport: ViewportClass } = await import("../scene/index.ts");
          if (cancelled) return;

          const initialPrefs = viewerPrefsStore.get();
          const createdForSession = sessionRef.current;
          const initialState = computeSessionState(
            createdForSession.scramble,
            createdForSession.entries,
            createdForSession.cursor,
          );

          const viewport = await ViewportClass.create(
            container,
            {
              theme: displayedThemeRef.current,
              state: initialState,
              cameraMode: initialPrefs.cameraMode,
              lightingMode: initialPrefs.lightingMode,
              onStateChange: (nextState, move, _anim, meta) => {
                handleViewportCommit(nextState, move, meta);
              },
              onDetentCross: () => vibrate(5),
              onContextLost: () => setContextLost(true),
              onContextRestored: () => setContextLost(false),
            },
            () => cancelled,
          );

          if (!viewport || cancelled) {
            viewport?.dispose();
            return;
          }

          mountedViewport = viewport;
          viewportRef.current = viewport;
          viewport.setHorizontalOverlayInset(overlayInsetPxRef.current);
          viewport.setTheme(displayedThemeRef.current);

          const latestPrefs = viewerPrefsStore.get();
          viewport.setCameraMode(latestPrefs.cameraMode);
          viewport.setLightingMode(latestPrefs.lightingMode);

          if (sessionRef.current !== createdForSession) {
            viewport.resetCube(
              computeSessionState(
                sessionRef.current.scramble,
                sessionRef.current.entries,
                sessionRef.current.cursor,
              ),
            );
          }
        } catch (err) {
          if (!cancelled) {
            setWebglError(
              err instanceof Error && err.message
                ? err.message
                : "WebGL 2 is unavailable in this browser.",
            );
          }
        }
      })();
    });

    return () => {
      cancelled = true;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      if (replayTimerRef.current !== null) {
        clearTimeout(replayTimerRef.current);
      }
      solver.dispose();
      solverClientRef.current = null;
      if (mountedViewport) {
        mountedViewport.dispose();
        mountedViewport = null;
      }
      viewportRef.current = null;
    };
  }, [stageRef, viewerPrefsStore, handleViewportCommit]);

  useEffect(() => {
    viewportRef.current?.setTheme(displayedTheme);
  }, [displayedTheme]);

  useEffect(() => {
    viewportRef.current?.setCameraMode(prefs.cameraMode);
  }, [prefs.cameraMode]);

  useEffect(() => {
    viewportRef.current?.setLightingMode(prefs.lightingMode);
  }, [prefs.lightingMode]);

  useEffect(() => {
    viewportRef.current?.setHorizontalOverlayInset(overlayInsetPx);
  }, [overlayInsetPx]);

  useEffect(() => {
    viewportRef.current?.setHintMove(hintMove);
  }, [hintMove]);

  // Live 60fps WCA timer updating DOM text directly without React re-renders
  useEffect(() => {
    if (session.phase !== "solving" || replayPlaying) {
      if (timerSpanRef.current) {
        timerSpanRef.current.textContent =
          session.phase === "solved" || (session.totalMs > 0 && session.cursor > 0)
            ? formatDurationMs(session.totalMs)
            : "0.00s";
      }
      return;
    }

    let rafId = 0;
    const tick = () => {
      if (timerSpanRef.current && solveStartPerfRef.current !== null) {
        timerSpanRef.current.textContent = formatDurationMs(
          performance.now() - solveStartPerfRef.current,
        );
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [timerSpanRef, session.phase, session.cursor, session.totalMs, replayPlaying]);

  const stopReplay = useCallback(() => {
    if (replayTimerRef.current !== null) {
      clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setReplayPlaying(false);
    setPausedNoticeMs(null);
  }, []);

  const stepToCursor = useCallback(
    (targetCursor: number) => {
      stopReplay();
      const vp = viewportRef.current;
      if (!vp) return;
      const cur = sessionRef.current;
      const clamped = Math.max(0, Math.min(targetCursor, cur.entries.length));
      const delta = clamped - cur.cursor;
      if (delta === 0) return;

      if (delta === 1) {
        vp.enqueueMove(cur.entries[cur.cursor].move, 0.14, { source: "program", intent: "silent" });
      } else if (delta === -1) {
        vp.enqueueMove(invertMove(cur.entries[cur.cursor - 1].move), 0.14, {
          source: "program",
          intent: "silent",
        });
      } else {
        vp.resetCube(computeSessionState(cur.scramble, cur.entries, clamped));
      }

      const updated = stepCursor(cur, clamped);
      sessionRef.current = updated;
      setSession(updated);
    },
    [stopReplay],
  );

  // Replay playback loop using `scaleGapMs` and `computeReplayTurnMs`
  useEffect(() => {
    if (!replayPlaying) return;
    let cancelled = false;

    const scheduleNext = (curCursor: number) => {
      if (cancelled) return;
      const cur = sessionRef.current;
      if (curCursor >= cur.entries.length) {
        setReplayPlaying(false);
        setPausedNoticeMs(null);
        return;
      }

      const entry = cur.entries[curCursor];
      const scaledGap = curCursor === 0 ? 120 : scaleGapMs(entry.gapMs, replayMode, replaySpeed);
      if (replayMode === "smart" && entry.gapMs > 1200) {
        setPausedNoticeMs(entry.gapMs);
      } else {
        setPausedNoticeMs(null);
      }

      replayTimerRef.current = setTimeout(() => {
        if (cancelled) return;
        const vp = viewportRef.current;
        if (!vp) return;

        const nextEntry = sessionRef.current.entries[curCursor + 1];
        const nextScaledGap = nextEntry
          ? scaleGapMs(nextEntry.gapMs, replayMode, replaySpeed)
          : 260;
        const turnSec = computeReplayTurnMs(nextScaledGap, replaySpeed) / 1000;

        vp.enqueueMove(entry.move, turnSec, { source: "program", intent: "silent" });

        const advanced = stepCursor(sessionRef.current, curCursor + 1);
        sessionRef.current = advanced;
        setSession(advanced);
        setPausedNoticeMs(null);

        scheduleNext(curCursor + 1);
      }, scaledGap);
    };

    const startCursor = sessionRef.current.cursor;
    if (startCursor >= sessionRef.current.entries.length) {
      viewportRef.current?.resetCube(computeSessionState(sessionRef.current.scramble, [], 0));
      const rewound = stepCursor(sessionRef.current, 0);
      sessionRef.current = rewound;
      setSession(rewound);
      scheduleNext(0);
    } else {
      scheduleNext(startCursor);
    }

    return () => {
      cancelled = true;
      if (replayTimerRef.current !== null) {
        clearTimeout(replayTimerRef.current);
        replayTimerRef.current = null;
      }
      setPausedNoticeMs(null);
    };
  }, [replayPlaying, replayMode, replaySpeed]);

  const handleScramble = useCallback(() => {
    stopReplay();
    const vp = viewportRef.current;
    if (!vp || vp.isAnimating()) return;
    solverClientRef.current?.warmUp();
    userTouchedSessionRef.current = true;

    const scramble = generateScramble(scrambleLengthRef.current);
    const fresh = createFreshSession(scramble);
    sessionRef.current = fresh;
    setSession(fresh);
    setHintMove(null);
    solveStartPerfRef.current = null;

    vp.resetCube(createSolvedCube());
    vp.enqueueMoves(scramble, 0.065, { source: "program", intent: "silent" });
  }, [stopReplay]);

  const handleHint = useCallback(async () => {
    const vp = viewportRef.current;
    const solver = solverClientRef.current;
    if (!vp || !solver || vp.isAnimating()) return;
    const state = vp.getCubeState();
    const solveCheckMode = pictureModeRef.current ? "picture" : "color";
    if (isSolved(state, solveCheckMode)) return;

    const spinnerTimer = window.setTimeout(() => setHintBusy(true), 100);
    try {
      const result = await solver.solve(state, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode,
      });
      setHintMove(result.moves[0] ?? null);
    } catch {
      showToast("Could not compute hint");
    } finally {
      window.clearTimeout(spinnerTimer);
      setHintBusy(false);
    }
  }, [showToast]);

  const handleAutoSolve = useCallback(async () => {
    stopReplay();
    const vp = viewportRef.current;
    const solver = solverClientRef.current;
    if (!vp || !solver || vp.isAnimating()) return;
    const state = vp.getCubeState();
    const solveCheckMode =
      pictureModeRef.current || themeHasImages(activeThemeRef.current) ? "picture" : "color";
    if (isSolved(state, solveCheckMode)) return;

    const spinnerTimer = window.setTimeout(() => setHintBusy(true), 100);
    try {
      const result = await solver.solve(state, {
        maxLength: 22,
        timeoutMs: 2000,
        solveCheckMode,
      });
      if (result.moves.length > 0) {
        autoSolvingRef.current = true;
        solveStartPerfRef.current = null;
        setHintMove(null);
        setAnimating(true);
        vp.enqueueMoves(result.moves, 0.12, { source: "program", intent: "autosolve" });
      }
    } catch {
      autoSolvingRef.current = false;
      showToast("Auto-solve timed out");
    } finally {
      window.clearTimeout(spinnerTimer);
      setHintBusy(false);
    }
  }, [showToast, stopReplay]);

  const handleRetry = useCallback(() => {
    stopReplay();
    solverClientRef.current?.cancel();
    autoSolvingRef.current = false;
    userTouchedSessionRef.current = true;
    const cur = sessionRef.current;
    const hasScramble = cur.scramble.length > 0;
    const fresh = createFreshSession(hasScramble ? cur.scramble : []);
    sessionRef.current = fresh;
    setSession(fresh);
    setHintMove(null);
    solveStartPerfRef.current = null;
    viewportRef.current?.resetCube(
      hasScramble ? applyMoves(createSolvedCube(), cur.scramble) : createSolvedCube(),
    );
  }, [stopReplay]);

  const handleShare = useCallback(
    async (target?: {
      scramble: readonly Move[];
      entries: readonly SolveSession["entries"][number][];
      totalMs: number;
      assisted: boolean;
      solved?: boolean;
      theme?: CubeTheme;
    }) => {
      const src = target ?? sessionRef.current;
      if (src.entries.length === 0 && src.scramble.length === 0) {
        showToast("Scramble or solve first to share");
        return;
      }
      const code = encodeSolveShare({
        scramble: src.scramble,
        entries: src.entries,
        totalMs: src.totalMs,
        assisted: src.assisted,
        theme: target?.theme ?? activeThemeRef.current,
      });
      const url = `${window.location.origin}${window.location.pathname}?r=${code}`;
      const payload = formatSolveSharePayload({
        scramble: src.scramble,
        entries: src.entries,
        totalMs: src.totalMs,
        assisted: src.assisted,
        solved: target ? (target.solved ?? target.totalMs > 0) : sessionRef.current.phase === "solved",
        url,
      });
      const outcome = await invokeShare(payload);
      if (outcome === "copied") {
        showToast("Share link copied!");
      } else if (outcome === "failed") {
        window.history.replaceState(null, "", `?r=${code}`);
        showToast("Share URL updated in address bar");
      }
    },
    [invokeShare, showToast],
  );

  const enterCustomScramble = useCallback(() => {
    stopReplay();
    solverClientRef.current?.cancel();
    autoSolvingRef.current = false;
    preCustomSessionRef.current = sessionRef.current;
    customScrambleRef.current = [];
    setCustomScrambleMoves([]);
    setHintMove(null);
    solveStartPerfRef.current = null;
    viewportRef.current?.resetCube(createSolvedCube());
  }, [stopReplay]);

  const undoCustomScrambleMove = useCallback(() => {
    const cur = customScrambleRef.current;
    if (!cur || cur.length === 0) return;
    const vp = viewportRef.current;
    if (!vp || vp.isAnimating()) return;
    const lastMove = cur[cur.length - 1];
    const nextMoves = cur.slice(0, -1);
    customScrambleRef.current = nextMoves;
    setCustomScrambleMoves(nextMoves);
    vp.enqueueMove(invertMove(lastMove), 0.14, { source: "program", intent: "silent" });
  }, []);

  const clearCustomScramble = useCallback(() => {
    if (customScrambleRef.current === null) return;
    customScrambleRef.current = [];
    setCustomScrambleMoves([]);
    viewportRef.current?.resetCube(createSolvedCube());
  }, []);

  const applyCustomNotation = useCallback((raw: string): { ok: boolean; error?: string } => {
    let parsed: Move[];
    try {
      parsed = parseMoveSequence(raw);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Invalid move notation",
      };
    }
    if (parsed.length === 0) {
      return { ok: false, error: "Enter at least one move (e.g. R U R' F2)" };
    }
    if (parsed.length > 255) {
      return { ok: false, error: "Maximum 255 moves allowed" };
    }
    customScrambleRef.current = parsed;
    setCustomScrambleMoves(parsed);
    viewportRef.current?.resetCube(applyMoves(createSolvedCube(), parsed));
    return { ok: true };
  }, []);

  const cancelCustomScramble = useCallback(() => {
    const prev = preCustomSessionRef.current ?? createFreshSession();
    preCustomSessionRef.current = null;
    customScrambleRef.current = null;
    setCustomScrambleMoves(null);
    sessionRef.current = prev;
    setSession(prev);
    viewportRef.current?.resetCube(computeSessionState(prev.scramble, prev.entries, prev.cursor));
  }, []);

  const commitCustomScramble = useCallback(
    (options?: { share?: boolean }) => {
      const moves = customScrambleRef.current;
      if (!moves || moves.length === 0) return;
      solverClientRef.current?.warmUp();
      userTouchedSessionRef.current = true;
      preCustomSessionRef.current = null;
      customScrambleRef.current = null;
      setCustomScrambleMoves(null);
      const fresh = createFreshSession(moves);
      sessionRef.current = fresh;
      setSession(fresh);
      setHintMove(null);
      solveStartPerfRef.current = null;
      if (options?.share) {
        void handleShare({
          scramble: moves,
          entries: [],
          totalMs: 0,
          assisted: false,
          solved: false,
        });
      }
    },
    [handleShare],
  );

  const handleReplayRecord = useCallback(
    (rec: PersistedSolveRecord) => {
      stopReplay();
      solverClientRef.current?.cancel();
      autoSolvingRef.current = false;
      customScrambleRef.current = null;
      setCustomScrambleMoves(null);
      preCustomSessionRef.current = null;
      userTouchedSessionRef.current = true;
      if (!viewerPrefsStore.get().showReplayBar) {
        viewerPrefsStore.set({ ...viewerPrefsStore.get(), showReplayBar: true });
      }
      const loaded: SolveSession = {
        scramble: rec.scramble,
        entries: rec.entries,
        cursor: 0,
        phase: "idle",
        assisted: rec.assisted,
        totalMs: rec.totalMs,
      };
      sessionRef.current = loaded;
      setSession(loaded);
      setHintMove(null);
      solveStartPerfRef.current = null;

      viewportRef.current?.resetCube(applyMoves(createSolvedCube(), rec.scramble));
    },
    [stopReplay, viewerPrefsStore],
  );

  const handleClearShareError = useCallback(() => {
    setShareError(null);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const applyHintMove = useCallback((move: Move) => {
    setHintMove(null);
    viewportRef.current?.enqueueMove(move, 0.16, { source: "program", intent: "user" });
  }, []);

  const resetCamera = useCallback(() => {
    viewportRef.current?.resetCamera();
  }, []);

  // Customizable keyboard shortcuts (face moves + utility actions)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!keyboardShortcutsRef.current || autoSolvingRef.current || keyboardBlocked) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const combo = eventToShortcutCombo(event);
      if (!combo) return;

      if (
        (combo === "Space" || combo === "Enter") &&
        target?.closest("button, a, summary, [role='button']")
      ) {
        return;
      }

      const action = shortcutLookupRef.current.get(combo);
      if (!action) return;

      if (action.startsWith("move.")) {
        const moveTarget = MOVE_SHORTCUT_TARGET[action as FaceMoveShortcutId];
        event.preventDefault();
        stopReplay();
        viewportRef.current?.enqueueViewMove(
          moveTarget.face,
          moveTarget.modifier,
          undefined,
          { source: "key", intent: "user" },
        );
        return;
      }

      switch (action) {
        case "action.undo":
          event.preventDefault();
          if (customScrambleRef.current !== null) {
            undoCustomScrambleMove();
          } else {
            stepToCursor(sessionRef.current.cursor - 1);
          }
          break;
        case "action.redo":
          event.preventDefault();
          if (customScrambleRef.current === null) {
            stepToCursor(sessionRef.current.cursor + 1);
          }
          break;
        case "action.retry":
          if (event.repeat || customScrambleRef.current !== null) return;
          event.preventDefault();
          handleRetry();
          break;
        case "action.newGame":
          if (event.repeat || customScrambleRef.current !== null) return;
          event.preventDefault();
          handleScramble();
          break;
        case "action.hint":
          if (event.repeat || customScrambleRef.current !== null) return;
          event.preventDefault();
          void handleHint();
          break;
        case "action.resetView":
          if (event.repeat) return;
          event.preventDefault();
          resetCamera();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    keyboardBlocked,
    stepToCursor,
    stopReplay,
    handleScramble,
    handleHint,
    handleRetry,
    resetCamera,
    undoCustomScrambleMove,
  ]);

  const deleteHistoryRecord = useCallback((rec: PersistedSolveRecord) => {
    setHistory((prev) => prev.filter((item) => item.id !== rec.id));
    if (rec.dbId !== undefined) {
      void cubePersistence.deleteHistoryEntry(rec.dbId);
    }
  }, []);

  const deleteUnreadableRecord = useCallback((id: number) => {
    setUnreadableHistory((prev) => prev.filter((item) => item.id !== id));
    void cubePersistence.deleteHistoryEntry(id);
  }, []);

  const clearHistoryRecords = useCallback(() => {
    setHistory([]);
    setUnreadableHistory([]);
    void cubePersistence.clearHistory();
  }, []);

  const currentCubeState = useMemo(
    () => computeSessionState(session.scramble, session.entries, session.cursor),
    [session.scramble, session.entries, session.cursor],
  );
  const colorSolved = isSolved(currentCubeState, "color");
  const currentlySolved = prefs.pictureMode
    ? isSolved(currentCubeState, "picture")
    : colorSolved;
  const autoSolveAlreadySolved = isSolved(
    currentCubeState,
    prefs.pictureMode || themeHasImages(displayedTheme) ? "picture" : "color",
  );
  const needsCenterAlign = prefs.pictureMode && colorSolved && !currentlySolved;
  const tps = computeTps(session.entries.length, session.totalMs);

  const hasScramble = session.scramble.length > 0;
  const canRedo = session.cursor < session.entries.length;
  const canRetry =
    session.cursor > 0 || session.entries.length > 0 || (!hasScramble && !currentlySolved);

  return {
    session,
    history,
    unreadableHistory,
    storageAvailable,
    shareError,
    contextLost,
    webglError,
    animating,
    replayPlaying,
    replayMode,
    replaySpeed,
    pausedNoticeMs,
    hintMove,
    hintBusy,
    customScrambleMoves,
    toast,
    shareCopied,
    currentlySolved,
    autoSolveAlreadySolved,
    needsCenterAlign,
    tps,
    hasScramble,
    canRedo,
    canRetry,
    solveBannerKey: String(solveCount),
    setReplayPlaying,
    setReplayMode,
    setReplaySpeed,
    stepToCursor,
    handleScramble,
    enterCustomScramble,
    undoCustomScrambleMove,
    clearCustomScramble,
    applyCustomNotation,
    cancelCustomScramble,
    commitCustomScramble,
    handleHint,
    handleAutoSolve,
    handleRetry,
    handleShare,
    handleReplayRecord,
    handleClearShareError,
    applyHintMove,
    resetCamera,
    deleteHistoryRecord,
    deleteUnreadableRecord,
    clearHistoryRecords,
  };
}
