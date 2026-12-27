import { useEffect, useState } from "react";
import { CUBE_FACES, ThemeStore, type CubeTheme } from "./themes/index.ts";

const themeStore = new ThemeStore();

export default function App() {
  const [activeTheme, setActiveTheme] = useState<CubeTheme>(() => themeStore.getActiveTheme());
  const themes = themeStore.listThemes();

  useEffect(() => {
    return themeStore.subscribe(() => {
      setActiveTheme(themeStore.getActiveTheme());
    });
  }, []);

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none">
      <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-4">
        <h1 className="pointer-events-auto text-base font-semibold tracking-tight sm:text-lg">
          RWBY Cube
        </h1>

        <label className="pointer-events-auto flex items-center gap-2 rounded-lg border border-black/10 bg-white/75 px-3 py-1.5 text-sm shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75">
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
      </header>

      <main className="flex h-full w-full items-center justify-center p-4">
        <section
          aria-label="3D cube stage placeholder"
          className="w-full max-w-md rounded-2xl border border-black/10 bg-white/75 p-5 shadow-lg backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/75"
        >
          <p className="text-xs font-medium tracking-wide uppercase opacity-65">
            Stage Placeholder — Three.js Canvas Next
          </p>
          <h2 className="mt-1 text-lg font-semibold">{activeTheme.name}</h2>
          {activeTheme.description ? (
            <p className="mt-1 text-sm opacity-75">{activeTheme.description}</p>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {CUBE_FACES.map((faceKey) => {
              const face = activeTheme.faces[faceKey];
              return (
                <div
                  key={faceKey}
                  className="flex items-center gap-2.5 rounded-xl border border-black/10 bg-black/[0.03] p-2.5 dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <span
                    className="h-7 w-7 shrink-0 rounded-md border border-black/15 shadow-inner dark:border-white/20"
                    style={{ backgroundColor: face.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">
                      {faceKey} · {face.label}
                    </div>
                    <div className="truncate font-mono text-[11px] opacity-65">{face.color}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
