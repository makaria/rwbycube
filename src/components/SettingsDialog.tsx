import { useEffect, useRef } from "react";
import type { ViewerPrefs } from "../libs/viewerPrefs.ts";
import type { LightingMode } from "../scene/index.ts";
import { CUBE_FACES, type CubeTheme } from "../themes/index.ts";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  themes: readonly CubeTheme[];
  activeTheme: CubeTheme;
  onSelectTheme: (themeId: string) => void;
  onOpenThemeEditor: () => void;
  prefs: ViewerPrefs;
  onUpdatePrefs: (patch: Partial<ViewerPrefs>) => void;
}

const LIGHTING_OPTIONS: ReadonlyArray<{
  value: LightingMode;
  label: string;
  hint: string;
}> = [
  {
    value: "studio",
    label: "Studio",
    hint: "Balanced soft lighting and reflections — clear colors with gentle 3D depth.",
  },
  {
    value: "glossy",
    label: "Glossy",
    hint: "Crisp specular clearcoat highlights and higher contrast like a polished speedcube.",
  },
  {
    value: "unlit",
    label: "Off (Unlit)",
    hint: "Flat, glare-free shading showing exact theme hex colors and artwork 1:1.",
  },
];

export default function SettingsDialog({
  open,
  onClose,
  themes,
  activeTheme,
  onSelectTheme,
  onOpenThemeEditor,
  prefs,
  onUpdatePrefs,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.setAttribute("closedby", "any");
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const activeLightingHint =
    LIGHTING_OPTIONS.find((opt) => opt.value === prefs.lightingMode)?.hint ?? "";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={(e) => {
        // Backdrop click fallback for browsers without native `closedby="any"`.
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="rwby-dialog w-[calc(100%-2rem)] max-w-md rounded-2xl border border-black/15 bg-white p-0 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex items-center justify-between border-b border-black/10 px-5 py-3.5 dark:border-white/10">
        <h2 id="settings-title" className="text-base font-semibold">
          Cube Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded-lg px-2.5 py-1 text-sm font-medium opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
        >
          Done
        </button>
      </div>

      <div className="space-y-5 overflow-y-auto p-5 text-sm">
        <section aria-label="Theme selection" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="settings-theme-select" className="font-medium">
              Theme
            </label>
            <div className="flex items-center gap-1.5">
              <select
                id="settings-theme-select"
                value={activeTheme.id}
                onChange={(e) => onSelectTheme(e.target.value)}
                className="rounded-lg border border-black/15 bg-black/[0.03] px-2.5 py-1.5 text-sm font-medium outline-none dark:border-white/15 dark:bg-white/[0.06]"
              >
                {themes.map((theme) => (
                  <option key={theme.id} value={theme.id} className="text-black dark:text-white">
                    {theme.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenThemeEditor();
                }}
                className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
              >
                Customize
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {CUBE_FACES.map((faceKey) => {
              const face = activeTheme.faces[faceKey];
              return (
                <div
                  key={faceKey}
                  className="flex items-center gap-2 rounded-lg border border-black/10 bg-black/[0.02] px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded border border-black/15 dark:border-white/20"
                    style={{ backgroundColor: face.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold">
                      {faceKey} · {face.label.split(" ")[0]}
                    </div>
                    <div className="truncate font-mono text-[10px] opacity-60">{face.color}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-label="Lighting mode" className="space-y-2">
          <span className="block font-medium">Lighting Mode</span>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]">
            {LIGHTING_OPTIONS.map((option) => {
              const active = prefs.lightingMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdatePrefs({ lightingMode: option.value })}
                  className={
                    active
                      ? "rounded-lg bg-white px-2 py-1.5 text-xs font-semibold shadow-sm dark:bg-zinc-800"
                      : "rounded-lg px-2 py-1.5 text-xs font-medium opacity-70 transition hover:opacity-100"
                  }
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs opacity-70">{activeLightingHint}</p>
        </section>

        <section className="space-y-3 border-t border-black/10 pt-4 dark:border-white/10">
          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <div className="font-medium">Free-Tumble Camera</div>
              <p className="text-xs opacity-70">
                Removes vertical pole lock so you can flip the cube completely upside down.
              </p>
            </div>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-amber-600"
              checked={prefs.cameraMode === "free-tumble"}
              onChange={(e) =>
                onUpdatePrefs({ cameraMode: e.target.checked ? "free-tumble" : "orbit" })
              }
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <div className="font-medium">Face Labels</div>
              <p className="text-xs opacity-70">
                Show face notation (R, L, F, B, U, D) and character names on stickers.
              </p>
            </div>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-amber-600"
              checked={prefs.showFaceLabels}
              onChange={(e) => onUpdatePrefs({ showFaceLabels: e.target.checked })}
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3">
            <div>
              <div className="font-medium">Sound Effects</div>
              <p className="text-xs opacity-70">
                Play subtle Web Audio clicks on turns and a chime when solved.
              </p>
            </div>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-amber-600"
              checked={prefs.soundEnabled}
              onChange={(e) => onUpdatePrefs({ soundEnabled: e.target.checked })}
            />
          </label>
        </section>
      </div>
    </dialog>
  );
}
