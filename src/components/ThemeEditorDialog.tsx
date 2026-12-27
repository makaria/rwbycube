import { useEffect, useRef, useState } from "react";
import { deleteFaceImage, resizeImageFileToDataUrl, saveFaceImage } from "../libs/imageStore.ts";
import {
  CUBE_FACES,
  RWBY_CHARACTER_COLORS,
  type CubeFace,
  type CubeTheme,
  type FaceImageLayout,
} from "../themes/index.ts";

interface ThemeEditorDialogProps {
  open: boolean;
  onClose: () => void;
  theme: CubeTheme;
  onSaveTheme: (theme: CubeTheme) => void;
  onDeleteTheme?: (themeId: string) => void;
}

const QUICK_SWATCHES = Object.values(RWBY_CHARACTER_COLORS);

function hexLuminance(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function findLowContrastPair(theme: CubeTheme): [CubeFace, CubeFace] | null {
  for (let i = 0; i < CUBE_FACES.length; i++) {
    for (let j = i + 1; j < CUBE_FACES.length; j++) {
      const f1 = CUBE_FACES[i];
      const f2 = CUBE_FACES[j];
      if (theme.faces[f1].image?.src && theme.faces[f2].image?.src) continue;
      const [r1, g1, b1] = hexLuminance(theme.faces[f1].color);
      const [r2, g2, b2] = hexLuminance(theme.faces[f2].color);
      const dist = Math.hypot(r1 - r2, g1 - g2, b1 - b2);
      if (dist < 0.22) return [f1, f2];
    }
  }
  return null;
}

export default function ThemeEditorDialog({
  open,
  onClose,
  theme,
  onSaveTheme,
  onDeleteTheme,
}: ThemeEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<CubeTheme>(theme);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (theme.builtIn) {
        setDraft({
          ...theme,
          id: `custom-${Date.now().toString(36)}`,
          name: `${theme.name} (Custom)`,
          builtIn: false,
        });
      } else {
        setDraft(theme);
      }
      setErrorMsg(null);
    }
  }, [open, theme]);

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

  const commitDraft = (next: CubeTheme) => {
    setDraft(next);
    onSaveTheme(next);
  };

  const handleUploadImage = async (face: CubeFace, file: File) => {
    try {
      setErrorMsg(null);
      const dataUrl = await resizeImageFileToDataUrl(file, 512);
      const imageKey = `${draft.id}:${face}:${Date.now().toString(36)}`;
      await saveFaceImage(imageKey, dataUrl);
      const cur = draft.faces[face];
      commitDraft({
        ...draft,
        faces: {
          ...draft.faces,
          [face]: {
            ...cur,
            image: {
              src: `idb:${imageKey}`,
              alt: cur.label,
              layout: cur.image?.layout ?? "full-face",
            },
          },
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load image");
    }
  };

  const handleClearImage = async (face: CubeFace) => {
    const cur = draft.faces[face];
    if (cur.image?.src.startsWith("idb:")) {
      await deleteFaceImage(cur.image.src.slice(4));
    }
    commitDraft({
      ...draft,
      faces: {
        ...draft.faces,
        [face]: { ...cur, image: null },
      },
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.id}.rwbycube.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      setErrorMsg(null);
      const text = await file.text();
      const parsed = JSON.parse(text) as CubeTheme;
      if (!parsed || typeof parsed !== "object" || !parsed.faces) {
        throw new Error("Invalid theme JSON");
      }
      const imported: CubeTheme = {
        ...parsed,
        id: parsed.builtIn || !parsed.id ? `imported-${Date.now().toString(36)}` : parsed.id,
        builtIn: false,
      };
      commitDraft(imported);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import JSON");
    }
  };

  const lowContrast = findLowContrastPair(draft);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="theme-editor-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="rwby-dialog w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-black/15 bg-white p-0 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex items-center justify-between border-b border-black/10 px-5 py-3.5 dark:border-white/10">
        <h2 id="theme-editor-title" className="text-base font-semibold">
          Customize Cube Theme
        </h2>
        <div className="flex items-center gap-2">
          {!theme.builtIn && onDeleteTheme ? (
            <button
              type="button"
              onClick={() => {
                onDeleteTheme(draft.id);
                onClose();
              }}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
            >
              Delete
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm font-medium opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            Done
          </button>
        </div>
      </div>

      <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-w-44 flex-1">
            <span className="mb-1 block text-xs font-medium opacity-70">Theme Name</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => commitDraft({ ...draft, name: e.target.value })}
              className="w-full rounded-lg border border-black/15 bg-black/[0.02] px-3 py-1.5 text-sm font-medium outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/[0.04]"
            />
          </label>

          <div className="flex items-end gap-1.5 pt-4">
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
            >
              Import JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportJson(file);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        {lowContrast ? (
          <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            Low contrast: faces <strong>{lowContrast[0]}</strong> and{" "}
            <strong>{lowContrast[1]}</strong> may look similar under 3D lighting.
          </p>
        ) : null}

        {errorMsg ? (
          <p className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </p>
        ) : null}

        <div className="space-y-3">
          {CUBE_FACES.map((faceKey) => {
            const face = draft.faces[faceKey];
            const layout: FaceImageLayout = face.image?.layout ?? "full-face";
            return (
              <div
                key={faceKey}
                className="space-y-2 rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 font-mono text-xs font-bold">{faceKey}</span>
                  <input
                    type="color"
                    aria-label={`${faceKey} face color`}
                    value={face.color}
                    onChange={(e) =>
                      commitDraft({
                        ...draft,
                        faces: {
                          ...draft.faces,
                          [faceKey]: { ...face, color: e.target.value.toUpperCase() },
                        },
                      })
                    }
                    className="h-7 w-9 cursor-pointer rounded border border-black/15 bg-transparent p-0.5 dark:border-white/20"
                  />
                  <input
                    type="text"
                    aria-label={`${faceKey} face label`}
                    value={face.label}
                    onChange={(e) =>
                      commitDraft({
                        ...draft,
                        faces: {
                          ...draft.faces,
                          [faceKey]: { ...face, label: e.target.value },
                        },
                      })
                    }
                    className="min-w-28 flex-1 rounded-lg border border-black/10 bg-transparent px-2.5 py-1 text-xs font-medium outline-none focus:border-amber-500 dark:border-white/15"
                  />

                  <label className="cursor-pointer rounded-lg border border-black/15 px-2.5 py-1 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10">
                    Upload Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadImage(faceKey, file);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  {face.image?.src ? (
                    <>
                      <select
                        aria-label={`${faceKey} image layout`}
                        value={layout}
                        onChange={(e) =>
                          commitDraft({
                            ...draft,
                            faces: {
                              ...draft.faces,
                              [faceKey]: {
                                ...face,
                                image: {
                                  ...face.image!,
                                  layout: e.target.value as FaceImageLayout,
                                },
                              },
                            },
                          })
                        }
                        className="rounded-lg border border-black/15 bg-transparent px-2 py-1 text-xs outline-none dark:border-white/15"
                      >
                        <option value="full-face" className="text-black dark:text-white">
                          Full 3×3
                        </option>
                        <option value="tile" className="text-black dark:text-white">
                          Per Sticker
                        </option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleClearImage(faceKey)}
                        className="rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-400"
                      >
                        Clear
                      </button>
                    </>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 pl-8">
                  {QUICK_SWATCHES.map((char) => (
                    <button
                      key={char.label}
                      type="button"
                      title={char.label}
                      onClick={() =>
                        commitDraft({
                          ...draft,
                          faces: {
                            ...draft.faces,
                            [faceKey]: {
                              ...face,
                              label: char.label,
                              color: char.color,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 rounded-full border border-black/20 transition hover:scale-125 dark:border-white/25"
                      style={{ backgroundColor: char.color }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
