import { useCallback, useEffect, useRef, useState } from "react";
import HistoryDialog from "./components/HistoryDialog.tsx";
import ReplayBar from "./components/ReplayBar.tsx";
import SettingsDialog from "./components/SettingsDialog.tsx";
import ThemeEditorDialog from "./components/ThemeEditorDialog.tsx";
import { playSolvedChime, playTurnClick, vibrate } from "./libs/audio.ts";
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
  recordMove,
  scaleGapMs,
  stepCursor,
  type CubeFace,
  type Move,
  type ReplayMode,
  type SolveSession,
} from "./engine/index.ts";
import { formatDurationMs } from "./libs/format.ts";
import {
  appendSolveRecord,
  createSolveHistoryStore,
  type SolveRecord,
} from "./libs/solveHistory.ts";
import { createViewerPrefsStore, type ViewerPrefs } from "./libs/viewerPrefs.ts";
import { CubeViewport, type CommitMeta } from "./scene/index.ts";
import {
  CUBE_FACES,
  RWBY_DEFAULT_THEME,
  ThemeStore,
  applyThemeOverrides,
  type CubeTheme,
  type CubeThemeOverrides,
} from "./themes/index.ts";

const themeStore = new ThemeStore();
const viewerPrefsStore = createViewerPrefsStore();
const historyStore = createSolveHistoryStore();

const KEY_TO_VIEW_FACE: Readonly<Record<string, CubeFace>> = {
  u: "U",
  d: "D",
  l: "L",
  r: "R",
  f: "F",
  b: "B",
};

function readInitialShareFromUrl(): {
  session: SolveSession | null;
  themeOverride: CubeTheme | null;
  error: string | null;
} {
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

export default function App() {
  const initialShareRef = useRef(readInitialShareFromUrl());
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(
    () => initialShareRef.current.themeOverride ?? themeStore.getActiveTheme(),
  );
  const [prefs, setPrefs] = useState<ViewerPrefs>(() => viewerPrefsStore.get());
  const [history, setHistory] = useState<SolveRecord[]>(() => historyStore.get());
  const [session, setSession] = useState<SolveSession>(
    () => initialShareRef.current.session ?? createFreshSession(),
  );
  const [shareError, setShareError] = useState<string | null>(
    () => initialShareRef.current.error,
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeEditorOpen, setThemeEditorOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [animating, setAnimating] = useState(false);

  // Replay & hint UI state
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayMode, setReplayMode] = useState<ReplayMode>("smart");
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [pausedNoticeMs, setPausedNoticeMs] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<Move | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<CubeViewport | null>(null);
  const solverClientRef = useRef<SolverClient | null>(null);
  const timerSpanRef = useRef<HTMLSpanElement | null>(null);

  // Mutable refs for 60fps timer & callbacks without stale closures
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const activeThemeRef = useRef(activeTheme);
  activeThemeRef.current = activeTheme;
  const soundEnabledRef = useRef(prefs.soundEnabled);
  soundEnabledRef.current = prefs.soundEnabled;
  const solveStartPerfRef = useRef<number | null>(null);
  const suppressCommitRef = useRef(false);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const themes = themeStore.listThemes();

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2200);
  }, []);

  useEffect(() => {
    return themeStore.subscribe(() => {
      setActiveTheme(themeStore.getActiveTheme());
    });
  }, []);

  useEffect(() => {
    return viewerPrefsStore.subscribe(() => {
      setPrefs(viewerPrefsStore.get());
    });
  }, []);

  useEffect(() => {
    return historyStore.subscribe(() => {
      setHistory(historyStore.get());
    });
  }, []);

  const handleViewportCommit = useCallback(
    (nextState: ReturnType<typeof createSolvedCube>, move: Move | null, meta?: CommitMeta) => {
      const vp = viewportRef.current;
      setAnimating(vp ? vp.isAnimating() : false);

      if (move === null || suppressCommitRef.current) {
        return;
      }

      if (soundEnabledRef.current) {
        playTurnClick();
      }
      if (meta?.source === "drag") {
        vibrate(10);
      }

      const cur = sessionRef.current;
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
      });
      sessionRef.current = updated;
      setSession(updated);
      setHintMove(null);

      if (updated.phase === "solved" && cur.phase !== "solved") {
        vp?.triggerSolveBurst(activeThemeRef.current);
        if (soundEnabledRef.current) {
          playSolvedChime();
        }
        appendSolveRecord(historyStore, {
          totalMs: updated.totalMs,
          moveCount: updated.entries.length,
          assisted: updated.assisted,
          themeId: activeThemeRef.current.id,
          scramble: updated.scramble,
          entries: updated.entries,
        });
      }

      // Unused parameter guard
      void nextState;
    },
    [],
  );

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const initialPrefs = viewerPrefsStore.get();
    const initialState = computeSessionState(
      sessionRef.current.scramble,
      sessionRef.current.entries,
      sessionRef.current.cursor,
    );

    const viewport = new CubeViewport(container, {
      theme: activeThemeRef.current,
      state: initialState,
      cameraMode: initialPrefs.cameraMode,
      lightingMode: initialPrefs.lightingMode,
      showFaceLabels: initialPrefs.showFaceLabels,
      onStateChange: (nextState, move, _anim, meta) => {
        handleViewportCommit(nextState, move, meta);
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });
    viewportRef.current = viewport;

    const solver = new SolverClient();
    solverClientRef.current = solver;

    return () => {
      if (replayTimerRef.current !== null) {
        clearTimeout(replayTimerRef.current);
      }
      solver.dispose();
      solverClientRef.current = null;
      viewport.dispose();
      viewportRef.current = null;
    };
  }, [handleViewportCommit]);

  useEffect(() => {
    viewportRef.current?.setTheme(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    viewportRef.current?.setCameraMode(prefs.cameraMode);
  }, [prefs.cameraMode]);

  useEffect(() => {
    viewportRef.current?.setLightingMode(prefs.lightingMode);
  }, [prefs.lightingMode]);

  useEffect(() => {
    viewportRef.current?.setShowFaceLabels(prefs.showFaceLabels);
  }, [prefs.showFaceLabels]);

  // Live 60fps WCA timer updating DOM text directly without React re-renders
  useEffect(() => {
    if (session.phase !== "solving" || replayPlaying) {
      if (timerSpanRef.current) {
        timerSpanRef.current.textContent =
          session.phase === "solved" || session.totalMs > 0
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
  }, [session.phase, session.totalMs, replayPlaying]);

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

      suppressCommitRef.current = true;
      if (delta === 1) {
        vp.enqueueMove(cur.entries[cur.cursor].move, 0.14);
      } else if (delta === -1) {
        vp.enqueueMove(invertMove(cur.entries[cur.cursor - 1].move), 0.14);
      } else {
        const snapState = computeSessionState(cur.scramble, cur.entries, clamped);
        vp.resetCube(snapState);
      }
      suppressCommitRef.current = false;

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

        suppressCommitRef.current = true;
        vp.enqueueMove(entry.move, turnSec);
        suppressCommitRef.current = false;

        const advanced = stepCursor(sessionRef.current, curCursor + 1);
        sessionRef.current = advanced;
        setSession(advanced);
        setPausedNoticeMs(null);

        scheduleNext(curCursor + 1);
      }, scaledGap);
    };

    const startCursor = sessionRef.current.cursor;
    if (startCursor >= sessionRef.current.entries.length) {
      suppressCommitRef.current = true;
      viewportRef.current?.resetCube(computeSessionState(sessionRef.current.scramble, [], 0));
      suppressCommitRef.current = false;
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

  // Keyboard shortcuts: U D L R F B (Shift = ') and Ctrl/Cmd+Z undo
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (settingsOpen || historyOpen || themeEditorOpen) return;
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

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          stepToCursor(sessionRef.current.cursor + 1);
        } else {
          stepToCursor(sessionRef.current.cursor - 1);
        }
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const face = KEY_TO_VIEW_FACE[event.key.toLowerCase()];
      if (!face) return;

      event.preventDefault();
      stopReplay();
      viewportRef.current?.enqueueViewMove(face, event.shiftKey ? "'" : "");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, historyOpen, themeEditorOpen, stepToCursor, stopReplay]);

  const handleScramble = useCallback(() => {
    stopReplay();
    const vp = viewportRef.current;
    if (!vp || vp.isAnimating()) return;
    solverClientRef.current?.warmUp();

    const scramble = generateScramble(20);
    const fresh = createFreshSession(scramble);
    sessionRef.current = fresh;
    setSession(fresh);
    setHintMove(null);
    solveStartPerfRef.current = null;

    suppressCommitRef.current = true;
    vp.resetCube(createSolvedCube());
    vp.enqueueMoves(scramble, 0.065);
    // Re-enable commit tracking on the next tick once scramble moves are queued
    setTimeout(() => {
      suppressCommitRef.current = false;
    }, 20 * 65 + 60);
  }, [stopReplay]);

  const handleHint = useCallback(async () => {
    const vp = viewportRef.current;
    const solver = solverClientRef.current;
    if (!vp || !solver || vp.isAnimating()) return;
    const state = vp.getCubeState();
    if (isSolved(state, "color")) return;

    const spinnerTimer = window.setTimeout(() => setHintBusy(true), 100);
    try {
      const result = await solver.solve(state, { maxLength: 22, timeoutMs: 2000 });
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
    if (isSolved(state, "color")) return;

    const spinnerTimer = window.setTimeout(() => setHintBusy(true), 100);
    try {
      const result = await solver.solve(state, { maxLength: 22, timeoutMs: 2000 });
      if (result.moves.length > 0) {
        setHintMove(null);
        setAnimating(true);
        vp.enqueueMoves(result.moves, 0.12);
      }
    } catch {
      showToast("Auto-solve timed out");
    } finally {
      window.clearTimeout(spinnerTimer);
      setHintBusy(false);
    }
  }, [showToast, stopReplay]);

  const handleReset = useCallback(() => {
    stopReplay();
    solverClientRef.current?.cancel();
    const fresh = createFreshSession();
    sessionRef.current = fresh;
    setSession(fresh);
    setHintMove(null);
    solveStartPerfRef.current = null;
    suppressCommitRef.current = true;
    viewportRef.current?.resetCube(createSolvedCube());
    suppressCommitRef.current = false;
  }, [stopReplay]);

  const handleShare = useCallback(
    async (target?: {
      scramble: readonly Move[];
      entries: readonly typeof session.entries[number][];
      totalMs: number;
      assisted: boolean;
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
      try {
        await navigator.clipboard.writeText(url);
        showToast("Share link copied!");
      } catch {
        window.history.replaceState(null, "", `?r=${code}`);
        showToast("Share URL updated in address bar");
      }
    },
    [showToast],
  );

  const handleReplayRecord = useCallback(
    (rec: SolveRecord) => {
      stopReplay();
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

      suppressCommitRef.current = true;
      viewportRef.current?.resetCube(applyMoves(createSolvedCube(), rec.scramble));
      suppressCommitRef.current = false;
      setReplayPlaying(true);
    },
    [stopReplay],
  );

  const handleClearShareError = useCallback(() => {
    setShareError(null);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const updatePrefs = (patch: Partial<ViewerPrefs>) => {
    viewerPrefsStore.set({ ...viewerPrefsStore.get(), ...patch });
  };

  const currentCubeState = computeSessionState(session.scramble, session.entries, session.cursor);
  const currentlySolved = isSolved(currentCubeState, "color");
  const tps = computeTps(session.entries.length, session.totalMs);

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none">
      <div
        ref={stageRef}
        className="h-full w-full touch-none"
        aria-label="Interactive 3D RWBY magic cube"
      />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <h1 className="text-base font-semibold tracking-tight sm:text-lg">RWBY Cube</h1>
          <div className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/75 px-3 py-1 text-xs font-medium shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75">
            <span
              className={
                currentlySolved
                  ? "h-2 w-2 rounded-full bg-emerald-500"
                  : "h-2 w-2 rounded-full bg-amber-500"
              }
              aria-hidden="true"
            />
            <span ref={timerSpanRef} className="font-mono font-semibold">
              {session.totalMs > 0 ? formatDurationMs(session.totalMs) : "0.00s"}
            </span>
            <span className="opacity-65">· {session.cursor} moves</span>
            {tps > 0 ? <span className="hidden opacity-65 sm:inline">· {tps.toFixed(1)} TPS</span> : null}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="rounded-lg border border-black/10 bg-white/75 px-2.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            History
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="rounded-lg border border-black/10 bg-white/75 px-2.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Share
          </button>

          <button
            type="button"
            onClick={() => viewportRef.current?.resetCamera()}
            className="hidden rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:inline-flex dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Reset View
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-lg border border-black/10 bg-white/75 px-2.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Settings
          </button>
        </div>
      </header>

      {shareError ? (
        <div
          role="alert"
          className="pointer-events-auto fixed inset-x-0 top-16 z-20 flex justify-center px-4"
        >
          <div className="flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/15 px-3.5 py-2 text-xs font-medium backdrop-blur-md">
            <span>Could not load shared solve: {shareError}</span>
            <button
              type="button"
              onClick={handleClearShareError}
              className="rounded-md bg-red-600 px-2 py-0.5 text-white hover:bg-red-500"
            >
              Start Fresh
            </button>
          </div>
        </div>
      ) : null}

      {contextLost ? (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-16 z-20 flex justify-center px-4"
        >
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
            WebGL context paused — waiting for browser recovery…
          </p>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-16 z-20 flex justify-center px-4"
        >
          <p className="rounded-full border border-black/10 bg-zinc-900/85 px-3.5 py-1 text-xs font-medium text-white shadow-md backdrop-blur-md dark:border-white/15 dark:bg-white/90 dark:text-zinc-900">
            {toast}
          </p>
        </div>
      ) : null}

      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 p-3 sm:p-4">
        {hintMove ? (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold backdrop-blur-md">
            <span>
              Best Next Move: <span className="font-mono text-sm">{hintMove}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                const m = hintMove;
                setHintMove(null);
                viewportRef.current?.enqueueMove(m, 0.16);
              }}
              className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] text-white hover:bg-amber-500"
            >
              Apply
            </button>
          </div>
        ) : null}

        <ReplayBar
          entries={session.entries}
          cursor={session.cursor}
          playing={replayPlaying}
          replayMode={replayMode}
          speed={replaySpeed}
          pausedNoticeMs={pausedNoticeMs}
          onTogglePlay={() => setReplayPlaying((p) => !p)}
          onStepTo={stepToCursor}
          onChangeMode={setReplayMode}
          onChangeSpeed={setReplaySpeed}
        />

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-black/10 bg-white/80 p-1.5 shadow-md backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/80">
          <button
            type="button"
            disabled={animating}
            onClick={handleScramble}
            className="rounded-xl px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:opacity-45 sm:text-sm dark:hover:bg-white/10"
          >
            Scramble
          </button>
          <button
            type="button"
            disabled={session.cursor === 0 || animating}
            onClick={() => stepToCursor(session.cursor - 1)}
            className="rounded-xl px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:opacity-40 sm:text-sm dark:hover:bg-white/10"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={currentlySolved || animating || hintBusy}
            onClick={() => void handleHint()}
            className="rounded-xl px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 disabled:opacity-45 sm:text-sm dark:hover:bg-white/10"
          >
            {hintBusy ? "Thinking…" : "Hint"}
          </button>
          <button
            type="button"
            disabled={currentlySolved || animating || hintBusy}
            onClick={() => void handleAutoSolve()}
            className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95 disabled:opacity-45 sm:text-sm"
          >
            Solve
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 sm:text-sm dark:hover:bg-white/10"
          >
            Reset
          </button>
        </div>

        <p className="hidden rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-center text-xs font-medium opacity-80 shadow-sm backdrop-blur-md sm:block dark:border-white/15 dark:bg-zinc-900/70">
          Drag a face to twist · Drag background to orbit · Keys: U D L R F B (Shift = &apos;) ·
          Ctrl/Cmd+Z Undo
        </p>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        themes={themes}
        activeTheme={activeTheme}
        onSelectTheme={(id) => themeStore.setActiveTheme(id)}
        onOpenThemeEditor={() => setThemeEditorOpen(true)}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
      />

      <ThemeEditorDialog
        open={themeEditorOpen}
        onClose={() => setThemeEditorOpen(false)}
        theme={activeTheme}
        onSaveTheme={(nextTheme) => {
          themeStore.saveCustomTheme(nextTheme);
          themeStore.setActiveTheme(nextTheme.id);
        }}
        onDeleteTheme={(id) => {
          themeStore.deleteCustomTheme(id);
        }}
      />

      <HistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        records={history}
        onReplayRecord={handleReplayRecord}
        onShareRecord={(rec) =>
          void handleShare({
            scramble: rec.scramble,
            entries: rec.entries,
            totalMs: rec.totalMs,
            assisted: rec.assisted,
            theme: themeStore.getThemeById(rec.themeId) ?? activeTheme,
          })
        }
        onClearHistory={() => historyStore.set([])}
      />
    </div>
  );
}
