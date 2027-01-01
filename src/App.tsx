import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import CubeActionBar from "./components/CubeActionBar.tsx";
import CustomScrambleBar from "./components/CustomScrambleBar.tsx";
import DataRestoreNotice from "./components/DataRestoreNotice.tsx";
import MobileBottomBar from "./components/MobileBottomBar.tsx";
import PWAUpdatePrompt from "./components/PWAUpdatePrompt.tsx";
import ReplayBar from "./components/ReplayBar.tsx";
import SolvedBanner from "./components/SolvedBanner.tsx";
import TopHud from "./components/TopHud.tsx";
import { readInitialShareFromUrl, useCubeSession } from "./hooks/useCubeSession.ts";
import { useMediaQuery } from "./hooks/useMediaQuery.ts";
import { deleteFaceImage } from "./libs/imageStore.ts";
import { formatControlTipsShortcuts } from "./libs/shortcuts.ts";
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
  const [initialShare] = useState(() => readInitialShareFromUrl(themeStore));
  const [themes, setThemes] = useState<CubeTheme[]>(() => themeStore.listThemes());
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(
    () => initialShare.themeOverride ?? themeStore.getActiveTheme(),
  );
  const [previewTheme, setPreviewTheme] = useState<CubeTheme | null>(null);
  const [prefs, setPrefs] = useState<ViewerPrefs>(() => viewerPrefsStore.get());

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [activePanel, setActivePanel] = useState<"themes" | "history" | "settings" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [recordingShortcut, setRecordingShortcut] = useState(false);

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
    solveBannerKey,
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
  } = useCubeSession({
    stageRef,
    timerSpanRef,
    themeStore,
    viewerPrefsStore,
    activeTheme,
    displayedTheme,
    prefs,
    keyboardBlocked: guideOpen || recordingShortcut || (!isDesktop && activePanel !== null),
    overlayInsetPx: isDesktop && activePanel !== null ? 400 : 0,
    initialShare,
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

        <TopHud
          timerSpanRef={timerSpanRef}
          totalMs={session.totalMs}
          cursor={session.cursor}
          tps={tps}
          currentlySolved={currentlySolved}
          needsCenterAlign={needsCenterAlign}
          animating={animating}
          showActionBar={prefs.showActionBar}
          showCustomScrambleButton={prefs.showCustomScrambleButton}
          inCustomScramble={customScrambleMoves !== null}
          canRetry={canRetry}
          hasScramble={hasScramble}
          canShare={customScrambleMoves === null && (session.entries.length > 0 || session.scramble.length > 0)}
          shareCopied={shareCopied}
          storageAvailable={storageAvailable}
          historyCount={history.length}
          activePanel={activePanel}
          shortcuts={prefs.shortcuts}
          onNewGame={handleScramble}
          onEnterCustomScramble={enterCustomScramble}
          onRetry={handleRetry}
          onResetCamera={resetCamera}
          onOpenGuide={() => setGuideOpen(true)}
          onShare={() => void handleShare()}
          onTogglePanel={togglePanel}
        />

        <DataRestoreNotice />
        <PWAUpdatePrompt />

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
          {customScrambleMoves !== null ? (
            <CustomScrambleBar
              moves={customScrambleMoves}
              animating={animating}
              onUndo={undoCustomScrambleMove}
              onClear={clearCustomScramble}
              onCancel={cancelCustomScramble}
              onApplyNotation={applyCustomNotation}
              onStartGame={() => commitCustomScramble()}
              onShareChallenge={() => commitCustomScramble({ share: true })}
            />
          ) : (
            <>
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
                onRetry={handleRetry}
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
                  shortcuts={prefs.shortcuts}
                  onUndo={() => stepToCursor(session.cursor - 1)}
                  onRedo={() => stepToCursor(session.cursor + 1)}
                  onRetry={handleRetry}
                  onHint={() => void handleHint()}
                  onSolve={() => void handleAutoSolve()}
                />
              ) : null}
            </>
          )}

          <MobileBottomBar
            storageAvailable={storageAvailable}
            historyCount={history.length}
            canShare={customScrambleMoves === null && (session.entries.length > 0 || session.scramble.length > 0)}
            shareCopied={shareCopied}
            activeSheet={activePanel}
            onShare={() => void handleShare()}
            onOpenHistory={() => setActivePanel("history")}
            onOpenThemes={() => setActivePanel("themes")}
            onOpenSettings={() => setActivePanel("settings")}
          />

          {prefs.showControlTips ? (
            <p className="hidden rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-center text-xs font-medium opacity-80 shadow-sm backdrop-blur-md sm:block [@media(max-height:520px)]:hidden dark:border-white/15 dark:bg-zinc-900/70">
              Drag a face to twist · Drag background to orbit
              {prefs.keyboardShortcuts
                ? ` · ${formatControlTipsShortcuts(prefs.shortcuts)}`
                : ""}
            </p>
          ) : null}
        </footer>
      </div>

      <Suspense fallback={null}>
        {guideOpen ? (
          <GuideDialog open shortcuts={prefs.shortcuts} onClose={() => setGuideOpen(false)} />
        ) : null}

        {activePanel === "settings" ? (
          <SettingsDialog
            open
            variant={isDesktop ? "sidebar" : "sheet"}
            onClose={closePanel}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
            onShortcutRecordingChange={setRecordingShortcut}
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
