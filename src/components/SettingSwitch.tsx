import { useId } from "react";

export interface SettingSwitchProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  className?: string;
}

/**
 * Accessible pill switch row with 44px+ touch target, modeled on Aha's GameSettingSwitch.
 */
export default function SettingSwitch({
  label,
  description,
  checked,
  onChange,
  className = "",
}: SettingSwitchProps) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const descId = `${baseId}-desc`;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={descId}
      onClick={() => onChange(!checked)}
      className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
        checked
          ? "border-amber-500/45 bg-amber-500/10"
          : "border-black/10 bg-black/[0.02] hover:bg-black/[0.04] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
      } ${className}`}
    >
      <div className="min-w-0">
        <div id={labelId} className="text-xs font-semibold">
          {label}
        </div>
        <div id={descId} className="text-[11px] leading-snug opacity-70">
          {description}
        </div>
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-amber-600" : "bg-black/20 dark:bg-white/25"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-4.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
