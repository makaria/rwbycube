import { useEffect, useState } from "react";
import {
  FACE_SHORTCUT_ROWS,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_PRESETS,
  STANDARD_SHORTCUTS,
  UTILITY_SHORTCUT_ITEMS,
  assignShortcut,
  detectShortcutPreset,
  eventToShortcutCombo,
  formatShortcutDisplay,
  isMacPlatform,
  type ShortcutActionId,
  type ShortcutMap,
  type ShortcutPresetId,
} from "../libs/shortcuts.ts";

export interface ShortcutEditorProps {
  shortcuts: ShortcutMap;
  onChange: (next: ShortcutMap) => void;
  onRecordingChange?: (recording: boolean) => void;
}

const PRESET_OPTIONS: ReadonlyArray<{ id: ShortcutPresetId; label: string }> = [
  { id: "standard", label: "Standard" },
  { id: "speedcuber", label: "Speedcuber" },
];

const PURE_MODIFIERS = new Set([
  "Shift",
  "Control",
  "Meta",
  "Alt",
  "AltGraph",
  "OS",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Dead",
  "Unidentified",
]);

/**
 * Inline keyboard shortcut remapper with presets, live key capture, and automatic conflict clearing.
 * Designed without inner scrollbars so it lives naturally inside `SettingsDialog`.
 */
export default function ShortcutEditor({
  shortcuts,
  onChange,
  onRecordingChange,
}: ShortcutEditorProps) {
  const [recordingAction, setRecordingAction] = useState<ShortcutActionId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isMac = isMacPlatform();
  const activePreset = detectShortcutPreset(shortcuts);

  useEffect(() => {
    onRecordingChange?.(recordingAction !== null);
  }, [recordingAction, onRecordingChange]);

  useEffect(() => {
    return () => {
      onRecordingChange?.(false);
    };
  }, [onRecordingChange]);

  useEffect(() => {
    if (recordingAction === null) return;

    const onCaptureKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (event.key === "Escape") {
        setRecordingAction(null);
        setNotice(null);
        return;
      }

      if (PURE_MODIFIERS.has(event.key)) {
        return;
      }

      if (event.key === "Tab") {
        setNotice("Tab is reserved for keyboard navigation");
        return;
      }

      const combo = eventToShortcutCombo(event);
      if (!combo) {
        setNotice("That key cannot be bound — try another key");
        return;
      }

      const { next, replacedAction } = assignShortcut(shortcuts, recordingAction, combo);
      onChange(next);
      setRecordingAction(null);
      if (replacedAction) {
        setNotice(
          `Assigned ${formatShortcutDisplay(combo, isMac)} (cleared from ${SHORTCUT_ACTION_LABELS[replacedAction]})`,
        );
      } else {
        setNotice(null);
      }
    };

    window.addEventListener("keydown", onCaptureKey, { capture: true });
    return () => window.removeEventListener("keydown", onCaptureKey, { capture: true });
  }, [recordingAction, shortcuts, onChange, isMac]);

  const applyPreset = (presetId: ShortcutPresetId) => {
    setRecordingAction(null);
    setNotice(null);
    onChange({ ...SHORTCUT_PRESETS[presetId] });
  };

  const handleReset = () => {
    setRecordingAction(null);
    setNotice(null);
    onChange({ ...STANDARD_SHORTCUTS });
  };

  const handleUnbind = () => {
    if (!recordingAction) return;
    const { next } = assignShortcut(shortcuts, recordingAction, null);
    onChange(next);
    setRecordingAction(null);
    setNotice(null);
  };

  const renderKeycap = (actionId: ShortcutActionId, extraClassName = "") => {
    const isRecording = recordingAction === actionId;
    const combo = shortcuts[actionId];
    const display = combo ? formatShortcutDisplay(combo, isMac) : "—";

    return (
      <button
        type="button"
        aria-pressed={isRecording}
        aria-label={
          isRecording
            ? `Press a key for ${SHORTCUT_ACTION_LABELS[actionId]}`
            : `${SHORTCUT_ACTION_LABELS[actionId]} shortcut: ${combo ? display : "unbound"}. Click to rebind.`
        }
        onClick={() => {
          setNotice(null);
          setRecordingAction((prev) => (prev === actionId ? null : actionId));
        }}
        className={`inline-flex min-h-8 cursor-pointer items-center justify-center rounded-lg border px-2 font-mono text-xs font-medium transition active:scale-95 ${
          isRecording
            ? "border-amber-500 bg-amber-500/20 text-amber-900 ring-2 ring-amber-500/35 dark:text-amber-100"
            : combo
              ? "border-black/15 bg-white text-zinc-900 shadow-xs hover:border-black/30 hover:bg-zinc-50 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-white/30 dark:hover:bg-zinc-700/80"
              : "border-dashed border-black/15 bg-transparent text-zinc-400 hover:border-black/30 hover:text-zinc-600 dark:border-white/15 dark:text-zinc-500 dark:hover:border-white/30 dark:hover:text-zinc-300"
        } ${extraClassName}`}
      >
        {isRecording ? "Press key…" : display}
      </button>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-black/10 bg-black/[0.025] p-3 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="Shortcut presets"
          className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-black/[0.06] p-0.5 dark:bg-white/[0.07]"
        >
          {PRESET_OPTIONS.map((option) => {
            const active = activePreset === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(option.id)}
                className={
                  active
                    ? "min-h-8 cursor-pointer rounded-md bg-white px-2 text-xs font-semibold shadow-xs dark:bg-zinc-800"
                    : "min-h-8 cursor-pointer rounded-md px-2 text-xs font-medium opacity-70 transition hover:opacity-100"
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={activePreset === "standard" && recordingAction === null}
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-black/10 bg-white/80 px-2.5 text-xs font-medium transition hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/15 dark:bg-zinc-800/80 dark:hover:bg-zinc-800"
        >
          Reset
        </button>
      </div>

      <div
        role="status"
        aria-live="polite"
        className={`flex min-h-9 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] leading-tight ${
          recordingAction
            ? "border border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-100"
            : "bg-black/[0.04] opacity-80 dark:bg-white/[0.05]"
        }`}
      >
        {recordingAction ? (
          <>
            <span className="truncate font-medium">
              Press key for {SHORTCUT_ACTION_LABELS[recordingAction]}…
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleUnbind}
                className="min-h-6 cursor-pointer rounded-md border border-black/15 bg-white/85 px-2 text-[11px] font-medium text-zinc-900 transition hover:bg-white dark:border-white/20 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                Unbind
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecordingAction(null);
                  setNotice(null);
                }}
                className="min-h-6 cursor-pointer rounded-md px-1.5 text-[11px] font-medium opacity-80 transition hover:opacity-100"
              >
                Cancel
              </button>
            </span>
          </>
        ) : (
          <span className="truncate">{notice ?? "Click any key to rebind · Esc cancels"}</span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold tracking-wide uppercase opacity-60">
          Face Moves (View-Relative)
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5 text-[10px] font-medium uppercase opacity-55">
          <span>Face</span>
          <span className="text-center">CW</span>
          <span className="text-center">CCW (&apos;)</span>
        </div>
        <div className="space-y-1">
          {FACE_SHORTCUT_ROWS.map((row) => (
            <div
              key={row.face}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5"
            >
              <span className="truncate text-xs font-medium">
                {row.name}{" "}
                <span className="font-mono text-[11px] opacity-60">({row.face})</span>
              </span>
              {renderKeycap(row.cwId, "w-full")}
              {renderKeycap(row.ccwId, "w-full")}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-black/10 pt-2.5 dark:border-white/10">
        <div className="text-[11px] font-semibold tracking-wide uppercase opacity-60">Actions</div>
        <div className="space-y-1">
          {UTILITY_SHORTCUT_ITEMS.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{item.label}</span>
              {renderKeycap(item.id, "min-w-24")}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
