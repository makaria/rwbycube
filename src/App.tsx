import { useCallback, useEffect, useRef, useState } from "react";
import SettingsDialog from "./components/SettingsDialog.tsx";
import {
  createSolvedCube,
  generateScramble,
  isSolved,
  solveCube,
  type CubeFace,
  type Move,
} from "./engine/index.ts";
import { createViewerPrefsStore, type ViewerPrefs } from "./libs/viewerPrefs.ts";
import { CubeViewport } from "./scene/index.ts";
import { ThemeStore, type CubeTheme } from "./themes/index.ts";

const themeStore = new ThemeStore();
const viewerPrefsStore = createViewerPrefsStore();
const initialCubeState = createSolvedCube();

const KEY_TO_VIEW_FACE: Readonly<Record<string, CubeFace>> = {
  u: "U",
  d: "D",
  l: "L",
  r: "R",
  f: "F",
  b: "B",
};

export default function App() {
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(() => themeStore.getActiveTheme());
  const [prefs, setPrefs] = useState<ViewerPrefs>(() => viewerPrefsStore.get());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [moveCount, setMoveCount] = useState(0);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [solved, setSolved] = useState(true);
  const [animating, setAnimating] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<CubeViewport | null>(null);
  const themes = themeStore.listThemes();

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
    const container = stageRef.current;
    if (!container) return;

    const initialPrefs = viewerPrefsStore.get();
    const viewport = new CubeViewport(container, {
      theme: themeStore.getActiveTheme(),
      state: initialCubeState,
      cameraMode: initialPrefs.cameraMode,
      lightingMode: initialPrefs.lightingMode,
      showFaceLabels: initialPrefs.showFaceLabels,
      onStateChange: (nextState, move, isStillAnimating) => {
        setSolved(isSolved(nextState, "color"));
        setAnimating(isStillAnimating);
        if (move === null) {
          setMoveCount(0);
          setLastMove(null);
        } else {
          setMoveCount((prev) => prev + 1);
          setLastMove(move);
        }
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });
    viewportRef.current = viewport;

    return () => {
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (settingsOpen || event.ctrlKey || event.metaKey || event.altKey) return;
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

      const face = KEY_TO_VIEW_FACE[event.key.toLowerCase()];
      if (!face) return;
      event.preventDefault();
      viewportRef.current?.enqueueViewMove(face, event.shiftKey ? "'" : "");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen]);

  const handleScramble = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewport.isAnimating()) return;
    const scramble = generateScramble(20);
    setAnimating(true);
    viewport.enqueueMoves(scramble, 0.075);
  }, []);

  const handleSolve = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewport.isAnimating()) return;
    const state = viewport.getCubeState();
    if (isSolved(state, "color")) return;
    const result = solveCube(state);
    if (result.moves.length === 0) return;
    setAnimating(true);
    viewport.enqueueMoves(result.moves, 0.14);
  }, []);

  const handleReset = useCallback(() => {
    viewportRef.current?.resetCube(createSolvedCube());
  }, []);

  const updatePrefs = (patch: Partial<ViewerPrefs>) => {
    viewerPrefsStore.set({ ...viewerPrefsStore.get(), ...patch });
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none">
      <div
        ref={stageRef}
        className="h-full w-full touch-none"
        aria-label="Interactive 3D RWBY magic cube"
      />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-4">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <h1 className="text-base font-semibold tracking-tight sm:text-lg">RWBY Cube</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/75 px-2.5 py-0.5 text-xs font-medium shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75">
            <span
              className={
                solved ? "h-2 w-2 rounded-full bg-emerald-500" : "h-2 w-2 rounded-full bg-amber-500"
              }
              aria-hidden="true"
            />
            {solved ? "Solved" : `Moves: ${moveCount}`}
            {lastMove ? <span className="font-mono opacity-65">· {lastMove}</span> : null}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <label className="hidden items-center gap-2 rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm shadow-sm backdrop-blur-md sm:flex dark:border-white/15 dark:bg-zinc-900/75">
            <span className="text-xs font-medium opacity-75">Theme</span>
            <select
              aria-label="Cube theme"
              className="bg-transparent font-medium outline-none"
              value={activeTheme.id}
              onChange={(e) => themeStore.setActiveTheme(e.target.value)}
            >
              {themes.map((theme) => (
                <option key={theme.id} value={theme.id} className="text-black dark:text-white">
                  {theme.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => viewportRef.current?.resetCamera()}
            className="rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Reset View
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Settings
          </button>
        </div>
      </header>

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

      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2.5 p-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-black/10 bg-white/80 p-1.5 shadow-md backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/80">
          <button
            type="button"
            disabled={animating}
            onClick={handleScramble}
            className="rounded-xl px-3.5 py-1.5 text-sm font-medium transition hover:bg-black/5 active:scale-95 disabled:opacity-45 dark:hover:bg-white/10"
          >
            Scramble
          </button>
          <button
            type="button"
            disabled={solved || animating}
            onClick={handleSolve}
            className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-amber-500 active:scale-95 disabled:opacity-45"
          >
            Solve
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl px-3.5 py-1.5 text-sm font-medium transition hover:bg-black/5 active:scale-95 dark:hover:bg-white/10"
          >
            Reset
          </button>
        </div>

        <p className="rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-center text-xs font-medium opacity-80 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/70">
          Keys: U D L R F B (Shift = &apos;) ·{" "}
          {prefs.cameraMode === "free-tumble" ? "Drag to tumble" : "Drag to orbit"} · Double-click
          to reset
        </p>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        themes={themes}
        activeTheme={activeTheme}
        onSelectTheme={(id) => themeStore.setActiveTheme(id)}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
      />
    </div>
  );
}
