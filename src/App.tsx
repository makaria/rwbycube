import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import CubeActionBar from "./components/CubeActionBar.tsx";
import DataRestoreNotice from "./components/DataRestoreNotice.tsx";
import MobileBottomBar from "./components/MobileBottomBar.tsx";
import ReplayBar from "./components/ReplayBar.tsx";
import SolvedBanner from "./components/SolvedBanner.tsx";
import { useCubeSession } from "./hooks/useCubeSession.ts";
import { useMediaQuery } from "./hooks/useMediaQuery.ts";
import { formatDurationMs } from "./libs/format.ts";
import { deleteFaceImage } from "./libs/imageStore.ts";
import { createViewerPrefsStore, type ViewerPrefs } from "./libs/viewerPrefs.ts";
import { ThemeStore, type CubeTheme } from "./themes/index.ts";
import { extractThemeImageKeys, findOrphanedImageKeys } from "./themes/themeDraft.ts";

const GuideDialog = lazy(() => import("./components/GuideDialog.tsx"));
const HistoryDialog = lazy(() => import("./components/HistoryDialog.tsx"));
const SettingsDialog = lazy(() => import("./components/SettingsDialog.tsx"));
const ThemesDialog = lazy(() => import("./components/themes/ThemesDialog.tsx"));

const themeStore = new ThemeStore();
const viewerPrefsStore = createViewerPrefsStore();

export default function App() {
  const [themes, setThemes] = useState<CubeTheme[]>(() => themeStore.listThemes());
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(() => themeStore.getActiveTheme());
  const [previewTheme, setPreviewTheme] = useState<CubeTheme | null>(null);
  const [prefs, setPrefs] = useState<ViewerPrefs>(() => viewerPrefsStore.get());

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [activePanel, setActivePanel] = useState<"themes" | "history" | "settings" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const stageRef = useRef<HTMLElement | null>(null);
  const timerSpanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    return themeStore.subscribe(() => {
      setThemes(themeStore.listThemes());
      setActiveTheme(themeStore.getActiveTheme());
    });
  }, []);

  useEffect(() => {
    return viewerPrefsStore.subscribe(() => {
      setPrefs(viewerPrefsStore.get());
    });
  }, []);

  const displayedTheme = previewTheme ?? activeTheme;

  const {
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
    toast,
    shareCopied,
    currentlySolved,
    autoSolveAlreadySolved,
    needsCenterAlign,
    tps,
    hasScramble,
    canRedo,
    canRetry,
    solveBannerKey,
    setReplayPlaying,
    setReplayMode,
    setReplaySpeed,
    stepToCursor,
    handleScramble,
    handleHint,
    handleAutoSolve,
    handleRetry,
    handleReplayCurrent,
    handleShare,
    handleReplayRecord,
    handleClearShareError,
    applyHintMove,
    resetCamera,
    deleteHistoryRecord,
    deleteUnreadableRecord,
    clearHistoryRecords,
  } = useCubeSession({
    stageRef,
    timerSpanRef,
    themeStore,
    viewerPrefsStore,
    activeTheme,
    displayedTheme,
    prefs,
    keyboardBlocked: guideOpen || (!isDesktop && activePanel !== null),
    overlayInsetPx: isDesktop && activePanel !== null ? 400 : 0,
    onInitialThemeOverride: setActiveTheme,
  });

  const togglePanel = useCallback((panel: "themes" | "history" | "settings") => {
    setActivePanel((prev) => {
      const next = prev === panel ? null : panel;
      if (next !== "themes") setPreviewTheme(null);
      return next;
    });
  }, []);

  const closePanel = useCallback(() => {
    setPreviewTheme(null);
    setActivePanel(null);
  }, []);

  const updatePrefs = (patch: Partial<ViewerPrefs>) => {
    viewerPrefsStore.set({ ...viewerPrefsStore.get(), ...patch });
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden select-none">
      <div className="relative h-full min-w-0 flex-1 overflow-hidden">
        <main
          ref={stageRef}
          className="h-full w-full touch-none"
          aria-label="Interactive 3D RWBY magic cube"
        />

        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-nowrap items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:p-4">
          <div className="pointer-events-auto flex min-w-0 items-center gap-2">
            <h1 className="sr-only text-base font-semibold tracking-tight sm:not-sr-only sm:text-lg">
              RWBY Cube
            </h1>
            <div className="inline-flex min-h-9 items-center gap-2 rounded-full border border-black/10 bg-white/75 px-3 py-1 text-xs font-medium shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75">
              <span
                className={
                  currentlySolved
                    ? "h-2 w-2 rounded-full bg-emerald-500"
                    : "h-2 w-2 rounded-full bg-amber-500"
                }
                aria-hidden="true"
              />
              <span ref={timerSpanRef} className="font-mono font-semibold tabular-nums">
                {session.totalMs > 0 ? formatDurationMs(session.totalMs) : "0.00s"}
              </span>
              <span className="opacity-65 tabular-nums">· {session.cursor} moves</span>
              {tps > 0 ? (
                <span className="hidden opacity-65 tabular-nums sm:inline">
                  · {tps.toFixed(1)} TPS
                </span>
              ) : null}
              {needsCenterAlign ? (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  Centers
                </span>
              ) : null}
            </div>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={animating}
              onClick={handleScramble}
              aria-label="New Game"
              title="New Game (Scramble)"
              className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3 sm:text-sm ${
                currentlySolved
                  ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                  : "border border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 shrink-0 opacity-80">
                <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
              </svg>
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline">New Game</span>
            </button>

            {!prefs.showActionBar ? (
              <button
                type="button"
                disabled={!canRetry || animating}
                onClick={handleRetry}
                aria-label={hasScramble ? "Retry current scramble" : "Retry — reset to solved cube"}
                title={hasScramble ? "Retry Scramble" : "Reset Cube"}
                className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-4 w-4 shrink-0 opacity-75 sm:hidden"
                >
                  <path
                    fillRule="evenodd"
                    d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="hidden sm:inline">Retry</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={resetCamera}
              aria-label="Reset View"
              title="Reset View"
              className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 sm:px-3 sm:text-sm dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 shrink-0 opacity-75 sm:hidden"
              >
                <path
                  fillRule="evenodd"
                  d="M1 8a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 018.07 3h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0016.07 6H17a2 2 0 012 2v7a2 2 0 01-2 2H3a2 2 0 01-2-2V8zm13.5 3a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM10 14a3 3 0 100-6 3 3 0 000 6z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="hidden sm:inline">Reset View</span>
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How to play and tips"
              title="How to play & tips"
              className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-black/10 bg-white/75 px-2 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-75">
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM8.94 6.94a.75.75 0 11-1.061-1.061 3 3 0 112.871 5.026v.345a.75.75 0 01-1.5 0v-.5c0-.72.57-1.172 1.081-1.287A1.5 1.5 0 108.94 6.94zM10 15a1 1 0 100-2 1 1 0 000 2z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            <div className="hidden items-center gap-2 lg:flex">
              <button
                type="button"
                disabled={!(session.entries.length > 0 || session.scramble.length > 0)}
                onClick={() => void handleShare()}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-75">
                  <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .792l6.733 3.367a2.5 2.5 0 11-.671 1.341l-6.733-3.367a2.5 2.5 0 110-3.475l6.733-3.366A2.52 2.52 0 0113 4.5z" />
                </svg>
                <span>{shareCopied ? "Copied!" : "Share"}</span>
              </button>

              {storageAvailable ? (
                <button
                  type="button"
                  aria-expanded={activePanel === "history"}
                  aria-controls={activePanel === "history" ? "rwby-history-dialog" : undefined}
                  onClick={() => togglePanel("history")}
                  className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
                    activePanel === "history"
                      ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
                  }`}
                >
                  {history.length > 0 ? `History (${history.length})` : "History"}
                </button>
              ) : null}

              <button
                type="button"
                aria-expanded={activePanel === "themes"}
                aria-controls={activePanel === "themes" ? "rwby-themes-dialog" : undefined}
                onClick={() => togglePanel("themes")}
                className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
                  activePanel === "themes"
                    ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                    : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
                }`}
              >
                Themes
              </button>

              <button
                type="button"
                aria-expanded={activePanel === "settings"}
                aria-controls={activePanel === "settings" ? "rwby-settings-dialog" : undefined}
                onClick={() => togglePanel("settings")}
                className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition active:scale-95 ${
                  activePanel === "settings"
                    ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                    : "border-black/10 bg-white/75 hover:bg-white/95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
                }`}
              >
                Settings
              </button>
            </div>
          </div>
        </header>

        <DataRestoreNotice />

        {shareError ? (
          <div
            role="alert"
            className="pointer-events-auto absolute inset-x-0 top-16 z-20 flex justify-center px-4"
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

        {webglError ? (
          <div
            role="alert"
            className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center p-4"
          >
            <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-black/10 bg-white/85 px-5 py-4 text-center shadow-lg backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/85">
              <p className="text-sm font-semibold">Could not initialize 3D WebGL 2 viewport</p>
              <p className="text-xs opacity-70">{webglError}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-9 cursor-pointer rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 active:scale-95 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                Reload Page
              </button>
            </div>
          </div>
        ) : null}

        {contextLost ? (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4"
          >
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
              WebGL context paused — waiting for browser recovery…
            </p>
          </div>
        ) : null}

        {toast ? (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4"
          >
            <p className="rounded-full border border-black/10 bg-zinc-900/85 px-3.5 py-1 text-xs font-medium text-white shadow-md backdrop-blur-md dark:border-white/15 dark:bg-white/90 dark:text-zinc-900">
              {toast}
            </p>
          </div>
        ) : null}

        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-2 sm:p-4">
          {hintMove ? (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold backdrop-blur-md">
              <span>
                Best Next Move: <span className="font-mono text-sm">{hintMove}</span>
              </span>
              <button
                type="button"
                onClick={() => applyHintMove(hintMove)}
                className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] text-white hover:bg-amber-500"
              >
                Apply
              </button>
            </div>
          ) : null}

          <SolvedBanner
            visible={prefs.showSolvedBanner && session.phase === "solved" && !replayPlaying}
            dismissKey={solveBannerKey}
            totalMs={session.totalMs}
            moveCount={session.entries.length}
            tps={tps}
            assisted={session.assisted}
            shareCopied={shareCopied}
            onReplay={handleReplayCurrent}
            onShare={() => void handleShare()}
            onNewGame={handleScramble}
          />

          <ReplayBar
            visible={prefs.showReplayBar}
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

          {prefs.showActionBar ? (
            <CubeActionBar
              animating={animating}
              canUndo={session.cursor > 0}
              canRedo={canRedo}
              canRetry={canRetry}
              hasScramble={hasScramble}
              canHint={!currentlySolved && !animating && !hintBusy}
              canSolve={!autoSolveAlreadySolved && !animating && !hintBusy}
              hintBusy={hintBusy}
              showHintButton={prefs.showHintButton}
              showSolveButton={prefs.showSolveButton}
              onUndo={() => stepToCursor(session.cursor - 1)}
              onRedo={() => stepToCursor(session.cursor + 1)}
              onRetry={handleRetry}
              onHint={() => void handleHint()}
              onSolve={() => void handleAutoSolve()}
            />
          ) : null}

          <MobileBottomBar
            storageAvailable={storageAvailable}
            historyCount={history.length}
            canShare={session.entries.length > 0 || session.scramble.length > 0}
            shareCopied={shareCopied}
            activeSheet={activePanel}
            onShare={() => void handleShare()}
            onOpenHistory={() => setActivePanel("history")}
            onOpenThemes={() => setActivePanel("themes")}
            onOpenSettings={() => setActivePanel("settings")}
          />

          {prefs.showControlTips ? (
            <p className="hidden rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-center text-xs font-medium opacity-80 shadow-sm backdrop-blur-md sm:block [@media(max-height:520px)]:hidden dark:border-white/15 dark:bg-zinc-900/70">
              Drag a face to twist · Drag background to orbit · Keys: U D L R F B (Shift = &apos;)
              · Ctrl/Cmd+Z Undo
            </p>
          ) : null}
        </footer>
      </div>

      <Suspense fallback={null}>
        {guideOpen ? <GuideDialog open onClose={() => setGuideOpen(false)} /> : null}

        {activePanel === "settings" ? (
          <SettingsDialog
            open
            variant={isDesktop ? "sidebar" : "sheet"}
            onClose={closePanel}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
          />
        ) : null}

        {activePanel === "themes" ? (
          <ThemesDialog
            open
            variant={isDesktop ? "sidebar" : "sheet"}
            onClose={closePanel}
            themes={themes}
            activeTheme={activeTheme}
            onSelectTheme={(id) => themeStore.setActiveTheme(id)}
            onPreviewTheme={setPreviewTheme}
            onSaveTheme={(nextTheme) => {
              themeStore.saveCustomTheme(nextTheme);
              themeStore.setActiveTheme(nextTheme.id);
            }}
            onDeleteTheme={(id) => {
              const deleted = themeStore.getThemeById(id);
              themeStore.deleteCustomTheme(id);
              if (deleted) {
                const orphaned = findOrphanedImageKeys(
                  extractThemeImageKeys(deleted),
                  themeStore.listThemes(),
                );
                for (const key of orphaned) {
                  void deleteFaceImage(key);
                }
              }
            }}
          />
        ) : null}

        {activePanel === "history" ? (
          <HistoryDialog
            open
            variant={isDesktop ? "sidebar" : "sheet"}
            onClose={closePanel}
            records={history}
            unreadableRecords={unreadableHistory}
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
            onDeleteRecord={deleteHistoryRecord}
            onDeleteUnreadable={deleteUnreadableRecord}
            onClearHistory={clearHistoryRecords}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
