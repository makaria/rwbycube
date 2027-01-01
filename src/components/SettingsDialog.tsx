import { useState } from "react";
import { detectShortcutPreset } from "../libs/shortcuts.ts";
import type { ScrambleLength, ViewerPrefs } from "../libs/viewerPrefs.ts";
import type { LightingMode } from "../scene/index.ts";
import SettingSwitch from "./SettingSwitch.tsx";
import ShortcutEditor from "./ShortcutEditor.tsx";
import PanelSurface from "./PanelSurface.tsx";

interface SettingsDialogProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  onClose: () => void;
  prefs: ViewerPrefs;
  onUpdatePrefs: (patch: Partial<ViewerPrefs>) => void;
  onShortcutRecordingChange?: (recording: boolean) => void;
}

const GITHUB_REPO_URL = "https://github.com/makaria/rwbycube";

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

const SCRAMBLE_LENGTH_OPTIONS: ReadonlyArray<{
  value: ScrambleLength;
  label: string;
  hint: string;
}> = [
  {
    value: 6,
    label: "Easy (6)",
    hint: "Short 6-move scrambles — quick warmups and learning picture themes.",
  },
  {
    value: 12,
    label: "Medium (12)",
    hint: "Balanced 12-move scrambles for relaxed casual solves.",
  },
  {
    value: 20,
    label: "WCA (20)",
    hint: "Standard 20-move competition-style scrambles.",
  },
];

export default function SettingsDialog({
  open,
  variant = "sheet",
  onClose,
  prefs,
  onUpdatePrefs,
  onShortcutRecordingChange,
}: SettingsDialogProps) {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const activeLightingHint =
    LIGHTING_OPTIONS.find((opt) => opt.value === prefs.lightingMode)?.hint ?? "";
  const activeScrambleHint =
    SCRAMBLE_LENGTH_OPTIONS.find((opt) => opt.value === prefs.scrambleLength)?.hint ?? "";
  const preset = detectShortcutPreset(prefs.shortcuts);
  const presetLabel =
    preset === "standard" ? "Standard" : preset === "speedcuber" ? "Speedcuber" : "Custom";

  return (
    <PanelSurface
      open={open}
      variant={variant}
      id="rwby-settings-dialog"
      title="Cube Settings"
      onClose={onClose}
      size="md"
    >
      <div className="space-y-5 text-sm">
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
                      ? "min-h-9 cursor-pointer rounded-lg bg-white px-2 py-1.5 text-xs font-semibold shadow-sm dark:bg-zinc-800"
                      : "min-h-9 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-medium opacity-70 transition hover:opacity-100"
                  }
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs opacity-70">{activeLightingHint}</p>
        </section>

        <section aria-label="Scramble length" className="space-y-2 border-t border-black/10 pt-4 dark:border-white/10">
          <span className="block font-medium">New Game Scramble Length</span>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]">
            {SCRAMBLE_LENGTH_OPTIONS.map((option) => {
              const active = prefs.scrambleLength === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdatePrefs({ scrambleLength: option.value })}
                  className={
                    active
                      ? "min-h-9 cursor-pointer rounded-lg bg-white px-2 py-1.5 text-xs font-semibold shadow-sm dark:bg-zinc-800"
                      : "min-h-9 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-medium opacity-70 transition hover:opacity-100"
                  }
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs opacity-70">{activeScrambleHint}</p>
        </section>

        <section aria-label="Controls and audio" className="space-y-2 border-t border-black/10 pt-4 dark:border-white/10">
          <div className="text-xs font-semibold tracking-wide uppercase opacity-60">
            Controls &amp; Audio
          </div>
          <SettingSwitch
            label="Picture Mode (Supercube)"
            description="Require all 6 center tiles to face upright to solve (for 3×3 picture cubes). Hint & Solve also orient rotated centers."
            checked={prefs.pictureMode}
            onChange={(next) => onUpdatePrefs({ pictureMode: next })}
          />
          <SettingSwitch
            label="Free-Tumble Camera"
            description="Removes vertical pole lock so you can flip the cube completely upside down."
            checked={prefs.cameraMode === "free-tumble"}
            onChange={(next) =>
              onUpdatePrefs({ cameraMode: next ? "free-tumble" : "orbit" })
            }
          />
          <SettingSwitch
            label="Sound Effects"
            description="Play subtle Web Audio clicks on turns and a chime when solved."
            checked={prefs.soundEnabled}
            onChange={(next) => onUpdatePrefs({ soundEnabled: next })}
          />
        </section>

        <section aria-label="Interface" className="space-y-2 border-t border-black/10 pt-4 dark:border-white/10">
          <div className="text-xs font-semibold tracking-wide uppercase opacity-60">
            Interface
          </div>
          <SettingSwitch
            label="Custom Scramble Button"
            description="Show a Custom button in the top bar to manually twist or paste a starting scramble you can play and share."
            checked={prefs.showCustomScrambleButton}
            onChange={(next) => onUpdatePrefs({ showCustomScrambleButton: next })}
          />
          <SettingSwitch
            label="Action Bar"
            description="Show Undo, Redo, Retry, and Assist controls below the cube."
            checked={prefs.showActionBar}
            onChange={(next) => onUpdatePrefs({ showActionBar: next })}
          />
          <SettingSwitch
            label="Hint Button"
            description="Show the Kociemba next-move Hint button in the action bar."
            checked={prefs.showHintButton}
            onChange={(next) =>
              onUpdatePrefs(next ? { showHintButton: true, showActionBar: true } : { showHintButton: false })
            }
          />
          <SettingSwitch
            label="Auto-Solve Button"
            description="Show the Solve button in the action bar to animate the remaining solution."
            checked={prefs.showSolveButton}
            onChange={(next) =>
              onUpdatePrefs(next ? { showSolveButton: true, showActionBar: true } : { showSolveButton: false })
            }
          />
          <SettingSwitch
            label="Solved Banner"
            description="Show a summary banner with Replay, Share, and New Game actions when you solve the cube."
            checked={prefs.showSolvedBanner}
            onChange={(next) => onUpdatePrefs({ showSolvedBanner: next })}
          />
          <SettingSwitch
            label="Replay Bar"
            description="Keep the move scrubber and playback speed bar visible below the cube."
            checked={prefs.showReplayBar}
            onChange={(next) => onUpdatePrefs({ showReplayBar: next })}
          />
          <SettingSwitch
            label="Keyboard Shortcuts"
            description="Enable customizable keyboard shortcuts for face turns and actions."
            checked={prefs.keyboardShortcuts}
            onChange={(next) => {
              if (!next) setShortcutsOpen(false);
              onUpdatePrefs({ keyboardShortcuts: next });
            }}
          />
          {prefs.keyboardShortcuts ? (
            <>
              <button
                type="button"
                aria-expanded={shortcutsOpen}
                onClick={() => setShortcutsOpen((prev) => !prev)}
                className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-black/10 bg-black/[0.03] px-3 py-1.5 text-xs font-medium transition hover:bg-black/[0.06] active:scale-[0.99] dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
              >
                <span>Customize Shortcuts</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-black/[0.08] px-2 py-0.5 text-[10px] leading-none font-semibold dark:bg-white/[0.12]">
                    {presetLabel}
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`h-4 w-4 opacity-65 transition-transform ${shortcutsOpen ? "rotate-180" : ""}`}
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                      clipRule="evenodd"
                    />
                  </svg>
                </span>
              </button>
              {shortcutsOpen ? (
                <ShortcutEditor
                  shortcuts={prefs.shortcuts}
                  onChange={(next) => onUpdatePrefs({ shortcuts: next })}
                  onRecordingChange={onShortcutRecordingChange}
                />
              ) : null}
            </>
          ) : null}
          <SettingSwitch
            label="Control Tips"
            description="Show the bottom drag, orbit, and keyboard shortcut hint bar."
            checked={prefs.showControlTips}
            onChange={(next) => onUpdatePrefs({ showControlTips: next })}
          />
        </section>

        <section
          aria-label="About"
          className="space-y-2 border-t border-black/10 pt-4 dark:border-white/10"
        >
          <div className="text-xs font-semibold tracking-wide uppercase opacity-60">About</div>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-black/10 bg-black/[0.03] px-3 py-2 text-xs font-medium transition hover:bg-black/[0.06] active:scale-[0.99] dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-4 w-4 shrink-0 opacity-80"
              >
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              <span className="truncate">Source Code on GitHub</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] opacity-60">makaria/rwbycube ↗</span>
          </a>
        </section>
      </div>
    </PanelSurface>
  );
}
