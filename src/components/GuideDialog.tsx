import {
  FACE_SHORTCUT_ROWS,
  detectShortcutPreset,
  formatShortcutDisplay,
  isMacPlatform,
  type ShortcutMap,
} from "../libs/shortcuts.ts";
import PanelSurface from "./PanelSurface.tsx";

const GITHUB_REPO_URL = "https://github.com/makaria/rwbycube";

interface GuideDialogProps {
  open: boolean;
  shortcuts: ShortcutMap;
  onClose: () => void;
}

export default function GuideDialog({ open, shortcuts, onClose }: GuideDialogProps) {
  const isMac = isMacPlatform();
  const preset = detectShortcutPreset(shortcuts);
  const undoKey = shortcuts["action.undo"]
    ? formatShortcutDisplay(shortcuts["action.undo"], isMac)
    : null;
  const redoKey = shortcuts["action.redo"]
    ? formatShortcutDisplay(shortcuts["action.redo"], isMac)
    : null;
  return (
    <PanelSurface
      open={open}
      variant="sheet"
      id="rwby-guide-dialog"
      title="How to Play & Tips"
      onClose={onClose}
      size="lg"
    >
      <div className="flex flex-col gap-4 text-xs leading-relaxed">
        <section className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
          <h3 className="font-bold text-amber-800 dark:text-amber-200">Goal &amp; WCA Timer</h3>
          <p className="mt-1 opacity-85">
            Match all 6 faces (or enable <strong>Picture Mode (Supercube)</strong> in{" "}
            <strong>Settings</strong> to also require upright center tiles on 3×3 picture cubes). Tap{" "}
            <strong>New Game</strong> in the top bar for a 20-move WCA-style scramble — the timer
            starts on your first move and stops automatically when solved. Use{" "}
            <strong>Retry</strong> in the action bar to restart the same scramble from move 0.
          </p>
        </section>

        <section className="space-y-1.5">
          <h3 className="font-bold tracking-wide uppercase opacity-65">
            Touch, Mouse &amp; Camera
          </h3>
          <ul className="list-disc space-y-1 rounded-xl border border-black/10 bg-black/[0.02] p-3 pl-7 opacity-85 dark:border-white/10 dark:bg-white/[0.03]">
            <li>
              <strong>Twist a slice:</strong> Drag any sticker (~25° or quick flick commits a 90°
              turn; 135°+ commits a 180° double turn).
            </li>
            <li>
              <strong>Orbit &amp; Zoom:</strong> Drag the background to orbit the cube; pinch or
              scroll to zoom.
            </li>
            <li>
              <strong>Reset View:</strong> Double-tap/click the background or tap the{" "}
              <strong>Reset View</strong> button in the top bar.
            </li>
            <li>
              <strong>Free-Tumble:</strong> Enable in <strong>Settings</strong> to remove the
              vertical pole lock and flip the cube completely upside down.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h3 className="font-bold tracking-wide uppercase opacity-65">Keyboard Shortcuts</h3>
          <ul className="list-disc space-y-1 rounded-xl border border-black/10 bg-black/[0.02] p-3 pl-7 opacity-85 dark:border-white/10 dark:bg-white/[0.03]">
            <li>
              <strong>Face turns (view-relative):</strong>{" "}
              {preset === "standard" ? (
                <>
                  <strong>U D L R F B</strong> clockwise (hold <strong>Shift</strong> for{" "}
                  <code className="font-mono">&apos;</code>).
                </>
              ) : (
                <>
                  <span className="font-medium">
                    {preset === "speedcuber" ? "Speedcuber" : "Custom"}
                  </span>{" "}
                  layout —{" "}
                  <span className="font-mono text-[11px]">
                    {FACE_SHORTCUT_ROWS.map((row) => {
                      const cw = shortcuts[row.cwId]
                        ? formatShortcutDisplay(shortcuts[row.cwId]!, isMac)
                        : "—";
                      const ccw = shortcuts[row.ccwId]
                        ? formatShortcutDisplay(shortcuts[row.ccwId]!, isMac)
                        : "—";
                      return `${row.face}:${cw}/${ccw}`;
                    }).join(" · ")}
                  </span>
                </>
              )}
            </li>
            <li>
              {undoKey || redoKey ? (
                <>
                  <strong>Undo / Redo:</strong>{" "}
                  <code className="font-mono">{undoKey ?? "Unbound"}</code> /{" "}
                  <code className="font-mono">{redoKey ?? "Unbound"}</code>.{" "}
                </>
              ) : null}
              Toggle or customize any binding in{" "}
              <strong>Settings → Interface → Keyboard Shortcuts</strong>.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h3 className="font-bold tracking-wide uppercase opacity-65">
            Hint, Auto-Solve &amp; Replay
          </h3>
          <ul className="list-disc space-y-1 rounded-xl border border-black/10 bg-black/[0.02] p-3 pl-7 opacity-85 dark:border-white/10 dark:bg-white/[0.03]">
            <li>
              <strong>Hint &amp; Solve:</strong> Powered by a Kociemba + Supercube solver. You can
              hide <strong>Hint</strong> or <strong>Solve</strong> anytime in{" "}
              <strong>Settings → Interface</strong>; Auto-Solve animates the solution without
              saving to History.
            </li>
            <li>
              <strong>Replay Bar:</strong> Scrub move-by-move or play back with{" "}
              <strong>Smart</strong>, <strong>Exact</strong>, or <strong>Study</strong> pacing at{" "}
              <code className="font-mono">0.5× / 1× / 2×</code>. Pin it anytime in{" "}
              <strong>Settings → Interface</strong>.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h3 className="font-bold tracking-wide uppercase opacity-65">
            Themes, Custom Art &amp; Storage
          </h3>
          <ul className="list-disc space-y-1 rounded-xl border border-black/10 bg-black/[0.02] p-3 pl-7 opacity-85 dark:border-white/10 dark:bg-white/[0.03]">
            <li>
              <strong>Themes &amp; Cell Gap:</strong> Switch between RWBY, RWBY Chibi (3×3), or
              Classic in <strong>Themes</strong>, or tap <strong>+ New Theme</strong> to pick
              colors, toggle <strong>Face Labels</strong>, adjust <strong>Cell Gap</strong> (down to{" "}
              <code className="font-mono">0%</code> seamless for portraits), and upload square{" "}
              <code className="font-mono">512×512 px</code> face art with live 3D preview.
            </li>
            <li>
              <strong>Persistence &amp; Sharing:</strong> Your active scramble, solve history, and
              uploaded art are saved locally in IndexedDB. Tap <strong>Share</strong> in the
              navigation bar (or solved banner) to copy or send a compact{" "}
              <code className="font-mono">?r=</code> replay link.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5 border-t border-black/10 pt-3 dark:border-white/10">
          <h3 className="font-bold tracking-wide uppercase opacity-65">Open Source</h3>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-9 w-full items-center gap-2 rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2 font-medium transition hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-4 w-4 shrink-0 opacity-80"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
            </svg>
            <span className="truncate">
              View source code on GitHub (makaria/rwbycube) ↗
            </span>
          </a>
        </section>
      </div>
    </PanelSurface>
  );
}
