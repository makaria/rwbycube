import { CUBE_FACES, type CubeTheme } from "../../themes/index.ts";

interface ThemeBrowserProps {
  themes: readonly CubeTheme[];
  activeTheme: CubeTheme;
  onSelectTheme: (themeId: string) => void;
  onEditTheme: (theme: CubeTheme) => void;
}

export default function ThemeBrowser({
  themes,
  activeTheme,
  onSelectTheme,
  onEditTheme,
}: ThemeBrowserProps) {
  const presetThemes = themes.filter((t) => t.builtIn);
  const customThemes = themes.filter((t) => !t.builtIn);

  const renderThemeCard = (theme: CubeTheme) => {
    const isSelected = theme.id === activeTheme.id;
    return (
      <div
        key={theme.id}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
          isSelected
            ? "border-amber-500/50 bg-amber-500/10"
            : "border-black/10 bg-black/[0.02] hover:bg-black/[0.04] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectTheme(theme.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <div className="grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-black/10 bg-black/5 p-1 dark:border-white/10 dark:bg-white/5">
            {CUBE_FACES.map((faceKey) => (
              <span
                key={faceKey}
                className="h-3 w-3 rounded-[3px] border border-black/15 dark:border-white/20"
                style={{ backgroundColor: theme.faces[faceKey].color }}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-h-5 items-center gap-1.5">
              <span className="truncate text-xs font-semibold sm:text-sm">{theme.name}</span>
              {isSelected ? (
                <span className="shrink-0 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white">
                  Active
                </span>
              ) : null}
            </div>
            {theme.description ? (
              <p className="mt-0.5 line-clamp-1 text-[11px] opacity-65">{theme.description}</p>
            ) : null}
          </div>
        </button>

        {!theme.builtIn ? (
          <button
            type="button"
            onClick={() => onEditTheme(theme)}
            className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-black/15 px-2.5 py-1 text-xs font-medium transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            Edit
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-4 text-sm">
      <section aria-label="Active theme faces" className="space-y-2">
        <div className="text-xs font-semibold tracking-wide uppercase opacity-60">Active Faces</div>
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

      <section
        aria-label="Preset themes"
        className="space-y-2 border-t border-black/10 pt-3 dark:border-white/10"
      >
        <div className="text-xs font-semibold tracking-wide uppercase opacity-60">Presets</div>
        <div className="space-y-2">{presetThemes.map(renderThemeCard)}</div>
      </section>

      <section
        aria-label="Custom themes"
        className="space-y-2 border-t border-black/10 pt-3 dark:border-white/10"
      >
        <div className="text-xs font-semibold tracking-wide uppercase opacity-60">
          Custom Themes ({customThemes.length})
        </div>
        {customThemes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 py-4 text-center text-xs opacity-65 dark:border-white/15">
            No custom themes yet — tap <strong>+ New Theme</strong> below to create one.
          </p>
        ) : (
          <div className="space-y-2">{customThemes.map(renderThemeCard)}</div>
        )}
      </section>
    </div>
  );
}
