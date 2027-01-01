import type { ScrambleLength, ViewerPrefs } from "../libs/viewerPrefs.ts";
import type { LightingMode } from "../scene/index.ts";
import SettingSwitch from "./SettingSwitch.tsx";
import PanelSurface from "./PanelSurface.tsx";

interface SettingsDialogProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  onClose: () => void;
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
}: SettingsDialogProps) {
  const activeLightingHint =
    LIGHTING_OPTIONS.find((opt) => opt.value === prefs.lightingMode)?.hint ?? "";
  const activeScrambleHint =
    SCRAMBLE_LENGTH_OPTIONS.find((opt) => opt.value === prefs.scrambleLength)?.hint ?? "";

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
            description="Allow U/D/L/R/F/B move keys and Ctrl/Cmd+Z undo."
            checked={prefs.keyboardShortcuts}
            onChange={(next) => onUpdatePrefs({ keyboardShortcuts: next })}
          />
          <SettingSwitch
            label="Control Tips"
            description="Show the bottom drag, orbit, and keyboard shortcut hint bar."
            checked={prefs.showControlTips}
            onChange={(next) => onUpdatePrefs({ showControlTips: next })}
          />
        </section>
      </div>
    </PanelSurface>
  );
}
