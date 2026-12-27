import { useEffect, useRef, useState } from "react";
import { createSolvedCube } from "./engine/index.ts";
import { CubeViewport } from "./scene/index.ts";
import { ThemeStore, type CubeTheme } from "./themes/index.ts";

const themeStore = new ThemeStore();
const initialCubeState = createSolvedCube();

export default function App() {
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(() => themeStore.getActiveTheme());
  const [showLabels, setShowLabels] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<CubeViewport | null>(null);
  const themes = themeStore.listThemes();

  useEffect(() => {
    return themeStore.subscribe(() => {
      setActiveTheme(themeStore.getActiveTheme());
    });
  }, []);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const viewport = new CubeViewport(container, {
      theme: themeStore.getActiveTheme(),
      state: initialCubeState,
      showFaceLabels: showLabels,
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
    viewportRef.current?.setShowFaceLabels(showLabels);
  }, [showLabels]);

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none">
      <div
        ref={stageRef}
        className="h-full w-full touch-none"
        aria-label="Interactive 3D RWBY magic cube"
      />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-4">
        <h1 className="pointer-events-auto text-base font-semibold tracking-tight sm:text-lg">
          RWBY Cube
        </h1>

        <div className="pointer-events-auto flex items-center gap-2">
          <label className="flex items-center gap-2 rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75">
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
            aria-pressed={showLabels}
            onClick={() => setShowLabels((prev) => !prev)}
            className="rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            {showLabels ? "Labels: On" : "Labels: Off"}
          </button>

          <button
            type="button"
            onClick={() => viewportRef.current?.resetCamera()}
            className="rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm font-medium shadow-sm backdrop-blur-md transition hover:bg-white/95 active:scale-95 dark:border-white/15 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/90"
          >
            Reset View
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

      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex justify-center p-4">
        <p className="rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-xs font-medium opacity-80 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/70">
          Drag to orbit · Scroll or pinch to zoom · Double-click to reset
        </p>
      </footer>
    </div>
  );
}
