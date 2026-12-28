import { useRef } from "react";
import {
  CUBE_FACES,
  RWBY_CHARACTER_COLORS,
  themeHasImages,
  type CubeFace,
  type CubeTheme,
  type FaceImageLayout,
} from "../../themes/index.ts";
import { findLowContrastPair } from "../../themes/themeDraft.ts";
import SettingSwitch from "../SettingSwitch.tsx";

const QUICK_SWATCHES = Object.values(RWBY_CHARACTER_COLORS);

interface ThemeEditorProps {
  draft: CubeTheme;
  errorMsg: string | null;
  imagePreviews: Readonly<Record<string, string>>;
  onChangeDraft: (next: CubeTheme) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onUploadImage: (face: CubeFace, file: File) => void;
  onClearImage: (face: CubeFace) => void;
}

export default function ThemeEditor({
  draft,
  errorMsg,
  imagePreviews,
  onChangeDraft,
  onExportJson,
  onImportJson,
  onUploadImage,
  onClearImage,
}: ThemeEditorProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const lowContrast = findLowContrastPair(draft);

  return (
    <div className="space-y-3.5 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-44 flex-1">
          <span className="mb-1 block text-xs font-medium opacity-70">Theme Name</span>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => onChangeDraft({ ...draft, name: e.target.value })}
            className="min-h-9 w-full rounded-lg border border-black/15 bg-black/[0.02] px-3 py-1.5 text-sm font-medium outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/[0.04]"
          />
        </label>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExportJson}
            className="min-h-9 cursor-pointer rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="min-h-9 cursor-pointer rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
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
              if (file) onImportJson(file);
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

      <div className="space-y-2 rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="theme-cell-gap" className="text-xs font-semibold">
            Cell Gap
          </label>
          <span className="font-mono text-[11px] opacity-70">
            {Math.round((draft.stickerGap ?? 1) * 100) === 0
              ? "0% · Seamless"
              : Math.round((draft.stickerGap ?? 1) * 100) === 100
                ? "100% · Standard"
                : `${Math.round((draft.stickerGap ?? 1) * 100)}%`}
          </span>
        </div>
        <input
          id="theme-cell-gap"
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round((draft.stickerGap ?? 1) * 100)}
          onChange={(e) => onChangeDraft({ ...draft, stickerGap: Number(e.target.value) / 100 })}
          className="h-5 w-full cursor-pointer accent-amber-600"
        />
        <div className="flex items-center gap-1.5">
          {(
            [
              { label: "Seamless (0%)", value: 0 },
              { label: "Slim (35%)", value: 0.35 },
              { label: "Standard (100%)", value: 1 },
            ] as const
          ).map((preset) => {
            const active = Math.abs((draft.stickerGap ?? 1) - preset.value) < 0.03;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeDraft({ ...draft, stickerGap: preset.value })}
                className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                    : "border-black/10 opacity-75 hover:opacity-100 dark:border-white/15"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <SettingSwitch
          label="Face Labels"
          description="Show face notation (R, L, F, B, U, D) and character names on stickers."
          checked={Boolean(draft.showFaceLabels)}
          onChange={(next) => onChangeDraft({ ...draft, showFaceLabels: next })}
        />
        <SettingSwitch
          label="Auto-Align Centers on Solve"
          description="Smoothly rotate twisted center tiles upright when finishing a Standard-mode solve."
          checked={draft.autoAlignCenters ?? themeHasImages(draft)}
          onChange={(next) => onChangeDraft({ ...draft, autoAlignCenters: next })}
        />
      </div>

      <div className="space-y-2.5">
        {CUBE_FACES.map((faceKey) => {
          const face = draft.faces[faceKey];
          const layout: FaceImageLayout = face.image?.layout ?? "full-face";
          const imageSrc = face.image?.src;
          const hasImage = Boolean(imageSrc);
          const previewSrc = imageSrc
            ? imageSrc.startsWith("idb:")
              ? imagePreviews[imageSrc]
              : imageSrc
            : undefined;
          return (
            <div
              key={faceKey}
              className="space-y-2 rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="flex items-center gap-2">
                <span className="w-5 shrink-0 font-mono text-xs font-bold">{faceKey}</span>
                <input
                  type="color"
                  aria-label={`${faceKey} face color`}
                  value={face.color}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draft,
                      faces: {
                        ...draft.faces,
                        [faceKey]: { ...face, color: e.target.value.toUpperCase() },
                      },
                    })
                  }
                  className="h-8 w-9 shrink-0 cursor-pointer rounded border border-black/15 bg-transparent p-0.5 dark:border-white/20"
                />
                <input
                  type="text"
                  aria-label={`${faceKey} face label`}
                  value={face.label}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draft,
                      faces: {
                        ...draft.faces,
                        [faceKey]: { ...face, label: e.target.value },
                      },
                    })
                  }
                  className="h-8 min-w-0 flex-1 rounded-lg border border-black/10 bg-transparent px-2.5 py-1 text-xs font-medium outline-none focus:border-amber-500 dark:border-white/15"
                />
              </div>

              <div className="flex items-center gap-1.5 pl-7">
                {QUICK_SWATCHES.map((char) => (
                  <button
                    key={char.label}
                    type="button"
                    title={char.label}
                    onClick={() =>
                      onChangeDraft({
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
                    className="h-4 w-4 cursor-pointer rounded-full border border-black/20 transition hover:scale-125 dark:border-white/25"
                    style={{ backgroundColor: char.color }}
                  />
                ))}
              </div>

              <div className="flex flex-nowrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2 dark:border-white/10">
                <div className="flex shrink-0 items-center gap-2">
                  {hasImage ? (
                    <div
                      className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: face.color }}
                    >
                      {previewSrc ? (
                        <img
                          src={previewSrc}
                          alt={`${faceKey} face preview`}
                          className="h-full w-full object-contain"
                        />
                      ) : null}
                    </div>
                  ) : null}
                  <label
                    title={
                      hasImage
                        ? "Pick a new image file to replace the current face image"
                        : "Upload a square image (recommended 512×512 px)"
                    }
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg border border-black/15 px-2.5 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    {hasImage ? "Replace" : "Upload Image"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUploadImage(faceKey, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {hasImage ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      aria-label={`${faceKey} image layout`}
                      title="Full 3×3 slices one image across all 9 stickers; Per Sticker repeats the image on every sticker"
                      value={layout}
                      onChange={(e) =>
                        onChangeDraft({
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
                      className="h-8 shrink-0 rounded-lg border border-black/15 bg-transparent px-2 text-xs outline-none dark:border-white/15"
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
                      onClick={() => onClearImage(faceKey)}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-2 text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
                    >
                      Clear
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <details className="rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]">
        <summary className="cursor-pointer font-medium select-none">
          Image upload tips — Transparent PNG/WebP (512×512 px) recommended
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed opacity-80">
          <li>
            <strong>Transparent Background (Recommended):</strong> Transparent{" "}
            <code className="font-mono">PNG</code>, <code className="font-mono">WebP</code>, or{" "}
            <code className="font-mono">SVG</code> images automatically blend over each face&apos;s
            theme color (and update live when you change the color), keeping all 6 faces easy to
            tell apart. Opaque images cover the full face like a picture/jigsaw cube.
          </li>
          <li>
            <strong>Size &amp; Ratio:</strong> Square <code className="font-mono">1:1</code> (
            <code className="font-mono">512×512 px</code> recommended; larger files auto-resize to
            max <code className="font-mono">512 px</code>; non-square images are centered without
            stretching).
          </li>
          <li>
            <strong>Layouts:</strong> <strong>Full 3×3</strong> slices one image across all 9
            stickers; <strong>Per Sticker</strong> repeats it on every sticker.
          </li>
          <li>
            <strong>Storage &amp; Sharing:</strong> Uploaded images stay locally in IndexedDB;{" "}
            <code className="font-mono">?r=</code> share links and JSON exports carry face colors.
          </li>
        </ul>
      </details>
    </div>
  );
}
