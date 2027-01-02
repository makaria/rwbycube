import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { SolverClient, computeSessionState } from "../engine/index.ts";
import { playSolvedChime, playTurnClick, vibrate } from "../libs/audio.ts";
import { createCubePersistence } from "../libs/cubePersistence.ts";
import { CubeSessionController } from "../libs/cubeSessionController.ts";
import { formatDurationMs } from "../libs/format.ts";
import type { InitialShareResult } from "../libs/share.ts";
import type { JsonStore } from "../libs/store.ts";
import type { ViewerPrefs } from "../libs/viewerPrefs.ts";
import type { CubeViewport } from "../scene/index.ts";
import type { CubeTheme } from "../themes/index.ts";

export interface UseCubeSessionOptions {
  stageRef: RefObject<HTMLElement | null>;
  timerSpanRef: RefObject<HTMLSpanElement | null>;
  viewerPrefsStore: JsonStore<ViewerPrefs>;
  activeTheme: CubeTheme;
  displayedTheme: CubeTheme;
  prefs: ViewerPrefs;
  keyboardBlocked: boolean;
  overlayInsetPx?: number;
  initialShare: InitialShareResult;
}

/**
 * Thin React adapter over `CubeSessionController`.
 * Mounts `CubeViewport`, syncs reactive props/theme/inset, drives the 60fps DOM timer span,
 * and binds global `keydown` events.
 */
export function useCubeSession({
  stageRef,
  timerSpanRef,
  viewerPrefsStore,
  activeTheme,
  displayedTheme,
  prefs,
  keyboardBlocked,
  overlayInsetPx = 0,
  initialShare,
}: UseCubeSessionOptions) {
  const viewportRef = useRef<CubeViewport | null>(null);
  const displayedThemeRef = useRef(displayedTheme);
  displayedThemeRef.current = displayedTheme;
  const overlayInsetPxRef = useRef(overlayInsetPx);
  overlayInsetPxRef.current = overlayInsetPx;

  const controllerRef = useRef<CubeSessionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new CubeSessionController({
      persistence: createCubePersistence(),
      viewerPrefsStore,
      initialTheme: activeTheme,
      initialPrefs: prefs,
      initialShare,
      audio: { playTurnClick, playSolvedChime, vibrate },
    });
  }
  const controller = controllerRef.current;

  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  // Sync reactive React props into the controller
  useEffect(() => {
    controller.syncContext({ activeTheme, prefs, keyboardBlocked });
  }, [controller, activeTheme, prefs, keyboardBlocked]);

  // StrictMode-safe lifecycle: start/stop controller and create/dispose SolverClient per mount
  useEffect(() => {
    const solver = new SolverClient();
    controller.attachSolver(solver);
    controller.start();
    return () => {
      controller.stop();
      controller.attachSolver(null);
      solver.dispose();
    };
  }, [controller]);

  // Mount Three.js viewport asynchronously after first paint
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    let cancelled = false;
    let frameId: number | null = null;
    let mountedViewport: CubeViewport | null = null;

    frameId = requestAnimationFrame(() => {
      frameId = null;
      void (async () => {
        try {
          const { CubeViewport: ViewportClass } = await import("../scene/index.ts");
          if (cancelled) return;

          const initialPrefs = viewerPrefsStore.get();
          const createdForSession = controller.getSnapshot().session;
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
              onStateChange: (nextState, move, meta) => {
                controller.handleViewportCommit(nextState, move, meta);
              },
              onDetentCross: () => vibrate(5),
              onContextLost: () => controller.setContextLost(true),
              onContextRestored: () => controller.setContextLost(false),
            },
            () => cancelled,
          );

          if (!viewport || cancelled) {
            viewport?.dispose();
            return;
          }

          mountedViewport = viewport;
          viewportRef.current = viewport;
          controller.attachViewport(viewport);
          viewport.setHorizontalOverlayInset(overlayInsetPxRef.current);
          viewport.setTheme(displayedThemeRef.current);

          const latestPrefs = viewerPrefsStore.get();
          viewport.setCameraMode(latestPrefs.cameraMode);
          viewport.setLightingMode(latestPrefs.lightingMode);

          const latestSession = controller.getSnapshot().session;
          if (latestSession !== createdForSession) {
            viewport.resetCube(
              computeSessionState(
                latestSession.scramble,
                latestSession.entries,
                latestSession.cursor,
              ),
            );
          }
        } catch (err) {
          if (!cancelled) {
            controller.setWebglError(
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
      controller.attachViewport(null);
      if (mountedViewport) {
        mountedViewport.dispose();
        mountedViewport = null;
      }
      viewportRef.current = null;
    };
  }, [stageRef, viewerPrefsStore, controller]);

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

  // Live 60fps WCA timer updating DOM text directly without React re-renders
  const { session, replayPlaying } = snapshot;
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
      const elapsed = controller.getLiveElapsedMs();
      if (timerSpanRef.current && elapsed !== null) {
        timerSpanRef.current.textContent = formatDurationMs(elapsed);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [timerSpanRef, controller, session.phase, session.cursor, session.totalMs, replayPlaying]);

  useEffect(() => {
    window.addEventListener("keydown", controller.handleKeyDown);
    return () => window.removeEventListener("keydown", controller.handleKeyDown);
  }, [controller]);

  return {
    ...snapshot,
    setReplayPlaying: controller.setReplayPlaying,
    setReplayMode: controller.setReplayMode,
    setReplaySpeed: controller.setReplaySpeed,
    stepToCursor: controller.stepToCursor,
    handleScramble: controller.handleScramble,
    enterCustomScramble: controller.enterCustomScramble,
    undoCustomScrambleMove: controller.undoCustomScrambleMove,
    clearCustomScramble: controller.clearCustomScramble,
    applyCustomNotation: controller.applyCustomNotation,
    cancelCustomScramble: controller.cancelCustomScramble,
    commitCustomScramble: controller.commitCustomScramble,
    handleHint: controller.handleHint,
    handleAutoSolve: controller.handleAutoSolve,
    handleRetry: controller.handleRetry,
    handleShare: controller.handleShare,
    handleReplayRecord: controller.handleReplayRecord,
    handleClearShareError: controller.handleClearShareError,
    applyHintMove: controller.applyHintMove,
    resetCamera: controller.resetCamera,
    deleteHistoryRecord: controller.deleteHistoryRecord,
    deleteUnreadableRecord: controller.deleteUnreadableRecord,
    clearHistoryRecords: controller.clearHistoryRecords,
  };
}
