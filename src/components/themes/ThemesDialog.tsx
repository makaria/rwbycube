import { useEffect, useRef, useState } from "react";
import { loadFaceImage, resizeImageFileToDataUrl } from "../../libs/imageStore.ts";
import {
  CUBE_FACES,
  ThemeDraftSession,
  createThemeDraft,
  serializeThemeJson,
  type CubeFace,
  type CubeTheme,
  type ThemeStore,
} from "../../themes/index.ts";
import PanelSurface from "../PanelSurface.tsx";
import ThemeBrowser from "./ThemeBrowser.tsx";
import ThemeEditor from "./ThemeEditor.tsx";

interface ThemesDialogProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  onClose: () => void;
  themeStore: ThemeStore;
  themes: readonly CubeTheme[];
  activeTheme: CubeTheme;
  onSelectTheme: (themeId: string) => void;
  onPreviewTheme: (theme: CubeTheme | null) => void;
}

export default function ThemesDialog({
  open,
  variant = "sheet",
  onClose,
  themeStore,
  themes,
  activeTheme,
  onSelectTheme,
  onPreviewTheme,
}: ThemesDialogProps) {
  const browseImportInputRef = useRef<HTMLInputElement | null>(null);
  const draftSessionRef = useRef<ThemeDraftSession | null>(null);

  const [mode, setMode] = useState<"browse" | "edit">("browse");
  const [isNewTheme, setIsNewTheme] = useState(true);
  const [draft, setDraft] = useState<CubeTheme>(() => createThemeDraft(activeTheme));
  const [isDirty, setIsDirty] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({});

  const cancelDraftSession = () => {
    draftSessionRef.current?.cancel();
    draftSessionRef.current = null;
    onPreviewTheme(null);
  };

  useEffect(() => {
    if (!open) {
      cancelDraftSession();
      setMode("browse");
      setConfirmDelete(false);
      setErrorMsg(null);
      setIsDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      cancelDraftSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open || mode !== "edit") return;
    let cancelled = false;
    const loader = themeStore.getImageStore()?.load ?? loadFaceImage;
    for (const faceKey of CUBE_FACES) {
      const src = draft.faces[faceKey].image?.src;
      if (!src || !src.startsWith("idb:") || imagePreviews[src]) continue;
      void loader(src.slice(4)).then((dataUrl) => {
        if (!cancelled && dataUrl) {
          setImagePreviews((prev) => (prev[src] ? prev : { ...prev, [src]: dataUrl }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [open, mode, draft.faces, imagePreviews, themeStore]);

  const syncFromSession = (session: ThemeDraftSession) => {
    const next = session.getDraft();
    setDraft(next);
    setIsDirty(session.isDirty());
    onPreviewTheme(next);
  };

  const startEdit = (source: CubeTheme, forceNew: boolean) => {
    cancelDraftSession();
    const session = new ThemeDraftSession(source, themeStore, { forceNew });
    draftSessionRef.current = session;
    setIsNewTheme(forceNew || Boolean(source.builtIn));
    setErrorMsg(null);
    setConfirmDelete(false);
    setMode("edit");
    syncFromSession(session);
  };

  const updateDraft = (next: CubeTheme) => {
    const session = draftSessionRef.current;
    if (!session) return;
    session.setDraft(next);
    syncFromSession(session);
  };

  const handleReset = () => {
    const session = draftSessionRef.current;
    if (!session) return;
    session.reset();
    setErrorMsg(null);
    setConfirmDelete(false);
    syncFromSession(session);
  };

  const handleCancelEdit = () => {
    cancelDraftSession();
    setErrorMsg(null);
    setConfirmDelete(false);
    setIsDirty(false);
    setMode("browse");
  };

  const handleSaveEdit = () => {
    const session = draftSessionRef.current;
    if (!session) return;
    session.commit();
    draftSessionRef.current = null;
    onPreviewTheme(null);
    setErrorMsg(null);
    setConfirmDelete(false);
    setIsDirty(false);
    setMode("browse");
  };

  const handleDialogClose = () => {
    cancelDraftSession();
    setMode("browse");
    setIsDirty(false);
    onClose();
  };

  const handleUploadImage = async (face: CubeFace, file: File) => {
    const session = draftSessionRef.current;
    if (!session) return;
    try {
      setErrorMsg(null);
      const dataUrl = await resizeImageFileToDataUrl(file, 512);
      const { imageSrc } = await session.uploadFaceImage(face, dataUrl);
      setImagePreviews((prev) => ({ ...prev, [imageSrc]: dataUrl }));
      syncFromSession(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load image");
    }
  };

  const handleClearImage = (face: CubeFace) => {
    const session = draftSessionRef.current;
    if (!session) return;
    session.clearFaceImage(face);
    syncFromSession(session);
  };

  const handleExportJson = () => {
    const blob = new Blob([serializeThemeJson(draft)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.id}.rwbycube.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    const session = draftSessionRef.current;
    if (!session) return;
    try {
      setErrorMsg(null);
      session.importJson(await file.text());
      setIsNewTheme(true);
      syncFromSession(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import JSON");
    }
  };

  const handleBrowseImportJson = async (file: File) => {
    try {
      setErrorMsg(null);
      const imported = themeStore.importThemeJson(await file.text());
      themeStore.setActiveTheme(imported.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import JSON");
    }
  };

  const footer =
    mode === "browse" ? (
      <div className="flex items-center justify-between gap-2">
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => browseImportInputRef.current?.click()}
            className="min-h-9 cursor-pointer whitespace-nowrap rounded-xl border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:bg-black/5 active:scale-95 sm:text-sm dark:border-white/15 dark:hover:bg-white/10"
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
        <button
          type="button"
          onClick={() => startEdit(activeTheme, true)}
          className="min-h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500 active:scale-95 sm:text-sm"
        >
          + New Theme
        </button>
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
                    cancelDraftSession();
                    themeStore.deleteCustomTheme(draft.id);
                    setConfirmDelete(false);
                    setIsDirty(false);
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
