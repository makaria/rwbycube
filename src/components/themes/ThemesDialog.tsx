import { useEffect, useRef, useState } from "react";
import {
  deleteFaceImage,
  loadFaceImage,
  resizeImageFileToDataUrl,
  saveFaceImage,
} from "../../libs/imageStore.ts";
import { CUBE_FACES, type CubeFace, type CubeTheme } from "../../themes/index.ts";
import {
  createThemeDraft,
  findOrphanedImageKeys,
  parseImportedThemeJson,
} from "../../themes/themeDraft.ts";
import PanelSurface from "../PanelSurface.tsx";
import ThemeBrowser from "./ThemeBrowser.tsx";
import ThemeEditor from "./ThemeEditor.tsx";

interface ThemesDialogProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  onClose: () => void;
  themes: readonly CubeTheme[];
  activeTheme: CubeTheme;
  onSelectTheme: (themeId: string) => void;
  onPreviewTheme: (theme: CubeTheme | null) => void;
  onSaveTheme: (theme: CubeTheme) => void;
  onDeleteTheme: (themeId: string) => void;
}

function deleteIdbKeys(keys: Iterable<string>): void {
  for (const key of keys) {
    void deleteFaceImage(key);
  }
}

export default function ThemesDialog({
  open,
  variant = "sheet",
  onClose,
  themes,
  activeTheme,
  onSelectTheme,
  onPreviewTheme,
  onSaveTheme,
  onDeleteTheme,
}: ThemesDialogProps) {
  const browseImportInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedKeysRef = useRef<Set<string>>(new Set());
  const removedKeysRef = useRef<Set<string>>(new Set());

  const [mode, setMode] = useState<"browse" | "edit">("browse");
  const [isNewTheme, setIsNewTheme] = useState(true);
  const [initialDraft, setInitialDraft] = useState<CubeTheme>(() => createThemeDraft(activeTheme));
  const [draft, setDraft] = useState<CubeTheme>(() => createThemeDraft(activeTheme));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({});

  const cleanupUnsavedEdit = () => {
    deleteIdbKeys(uploadedKeysRef.current);
    uploadedKeysRef.current.clear();
    removedKeysRef.current.clear();
    onPreviewTheme(null);
  };

  useEffect(() => {
    if (!open) {
      cleanupUnsavedEdit();
      setMode("browse");
      setConfirmDelete(false);
      setErrorMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      deleteIdbKeys(uploadedKeysRef.current);
      uploadedKeysRef.current.clear();
      removedKeysRef.current.clear();
      onPreviewTheme(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open || mode !== "edit") return;
    let cancelled = false;
    for (const faceKey of CUBE_FACES) {
      const src = draft.faces[faceKey].image?.src;
      if (!src || !src.startsWith("idb:") || imagePreviews[src]) continue;
      void loadFaceImage(src.slice(4)).then((dataUrl) => {
        if (!cancelled && dataUrl) {
          setImagePreviews((prev) => (prev[src] ? prev : { ...prev, [src]: dataUrl }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [open, mode, draft.faces, imagePreviews]);

  const startEdit = (source: CubeTheme, forceNew: boolean) => {
    const cloned = createThemeDraft(source, forceNew);
    uploadedKeysRef.current.clear();
    removedKeysRef.current.clear();
    setIsNewTheme(forceNew || Boolean(source.builtIn));
    setInitialDraft(cloned);
    setDraft(cloned);
    setErrorMsg(null);
    setConfirmDelete(false);
    setMode("edit");
    onPreviewTheme(cloned);
  };

  const updateDraft = (next: CubeTheme) => {
    setDraft(next);
    onPreviewTheme(next);
  };

  const handleReset = () => {
    deleteIdbKeys(uploadedKeysRef.current);
    uploadedKeysRef.current.clear();
    removedKeysRef.current.clear();
    setDraft(initialDraft);
    setErrorMsg(null);
    setConfirmDelete(false);
    onPreviewTheme(initialDraft);
  };

  const handleCancelEdit = () => {
    cleanupUnsavedEdit();
    setErrorMsg(null);
    setConfirmDelete(false);
    setMode("browse");
  };

  const handleSaveEdit = () => {
    const nextThemes = [...themes.filter((t) => t.id !== draft.id), draft];
    const orphaned = findOrphanedImageKeys(removedKeysRef.current, nextThemes);
    deleteIdbKeys(orphaned);
    removedKeysRef.current.clear();
    uploadedKeysRef.current.clear();
    onPreviewTheme(null);
    onSaveTheme(draft);
    setErrorMsg(null);
    setConfirmDelete(false);
    setMode("browse");
  };

  const handleDialogClose = () => {
    cleanupUnsavedEdit();
    setMode("browse");
    onClose();
  };

  const handleUploadImage = async (face: CubeFace, file: File) => {
    try {
      setErrorMsg(null);
      const dataUrl = await resizeImageFileToDataUrl(file, 512);
      const imageKey = `${draft.id}:${face}:${Date.now().toString(36)}`;
      await saveFaceImage(imageKey, dataUrl);
      uploadedKeysRef.current.add(imageKey);
      const idbSrc = `idb:${imageKey}`;
      setImagePreviews((prev) => ({ ...prev, [idbSrc]: dataUrl }));

      const cur = draft.faces[face];
      if (cur.image?.src.startsWith("idb:")) {
        const oldKey = cur.image.src.slice(4);
        if (uploadedKeysRef.current.has(oldKey)) {
          uploadedKeysRef.current.delete(oldKey);
          void deleteFaceImage(oldKey);
        } else {
          removedKeysRef.current.add(oldKey);
        }
      }

      updateDraft({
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

  const handleClearImage = (face: CubeFace) => {
    const cur = draft.faces[face];
    if (cur.image?.src.startsWith("idb:")) {
      const oldKey = cur.image.src.slice(4);
      if (uploadedKeysRef.current.has(oldKey)) {
        uploadedKeysRef.current.delete(oldKey);
        void deleteFaceImage(oldKey);
      } else {
        removedKeysRef.current.add(oldKey);
      }
    }
    updateDraft({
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
      const existingIds = new Set(themes.map((t) => t.id));
      const imported = parseImportedThemeJson(await file.text(), existingIds);
      deleteIdbKeys(uploadedKeysRef.current);
      uploadedKeysRef.current.clear();
      removedKeysRef.current.clear();
      setIsNewTheme(true);
      updateDraft(imported);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import JSON");
    }
  };

  const handleBrowseImportJson = async (file: File) => {
    try {
      setErrorMsg(null);
      const existingIds = new Set(themes.map((t) => t.id));
      const imported = parseImportedThemeJson(await file.text(), existingIds);
      onSaveTheme(imported);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import JSON");
    }
  };

  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);

  const footer =
    mode === "browse" ? (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={() => browseImportInputRef.current?.click()}
            className="min-h-9 cursor-pointer rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 sm:text-sm dark:border-white/15 dark:hover:bg-white/10"
          >
            Import JSON
          </button>
          <input
            ref={browseImportInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleBrowseImportJson(file);
              e.target.value = "";
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          {!activeTheme.builtIn ? (
            <button
              type="button"
              onClick={() => startEdit(activeTheme, false)}
              className="min-h-9 cursor-pointer rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 sm:text-sm dark:border-white/15 dark:hover:bg-white/10"
            >
              Edit Current
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => startEdit(activeTheme, true)}
            className="min-h-9 cursor-pointer rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95 sm:text-sm"
          >
            + New Theme
          </button>
        </div>
      </div>
    ) : (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!isDirty}
            onClick={handleReset}
            className="min-h-9 cursor-pointer rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:hover:bg-white/10"
          >
            Reset
          </button>
          {!isNewTheme ? (
            confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    cleanupUnsavedEdit();
                    onDeleteTheme(draft.id);
                    setConfirmDelete(false);
                    setMode("browse");
                  }}
                  className="min-h-9 cursor-pointer rounded-xl bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-9 cursor-pointer rounded-xl px-2 py-1.5 text-xs font-medium opacity-75 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-9 cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
              >
                Delete
              </button>
            )
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCancelEdit}
            className="min-h-9 cursor-pointer rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveEdit}
            className="min-h-9 cursor-pointer rounded-xl bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95"
          >
            Save
          </button>
        </div>
      </div>
    );

  return (
    <PanelSurface
      open={open}
      variant={variant}
      id="rwby-themes-dialog"
      title={
        mode === "browse"
          ? "Cube Themes"
          : isNewTheme
            ? "New Custom Theme"
            : "Edit Custom Theme"
      }
      onClose={handleDialogClose}
      footer={footer}
      size="lg"
    >
      {mode === "browse" ? (
        <div className="space-y-3">
          {errorMsg ? (
            <p className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </p>
          ) : null}
          <ThemeBrowser
            themes={themes}
            activeTheme={activeTheme}
            onSelectTheme={onSelectTheme}
            onEditTheme={(theme) => startEdit(theme, false)}
          />
        </div>
      ) : (
        <ThemeEditor
          draft={draft}
          errorMsg={errorMsg}
          imagePreviews={imagePreviews}
          onChangeDraft={updateDraft}
          onExportJson={handleExportJson}
          onImportJson={(file) => void handleImportJson(file)}
          onUploadImage={(face, file) => void handleUploadImage(face, file)}
          onClearImage={handleClearImage}
        />
      )}
    </PanelSurface>
  );
}
