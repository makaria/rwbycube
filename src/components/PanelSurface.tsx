import { useEffect, useId, useRef, type ReactNode } from "react";

export interface PanelSurfaceProps {
  open: boolean;
  variant?: "sheet" | "sidebar";
  id?: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
}

const SIZE_CLASSES: Record<"md" | "lg", string> = {
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
};

function isPointerOutsideDialog(e: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

/**
 * Unified panel surface: renders a non-overlapping right-side desktop (`lg+`) sidebar
 * when `variant="sidebar"`, or a native modal `<dialog>` bottom sheet / modal when `variant="sheet"`.
 */
export default function PanelSurface({
  open,
  variant = "sheet",
  id,
  title,
  onClose,
  children,
  headerActions,
  footer,
  size = "md",
}: PanelSurfaceProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const isSheet = variant === "sheet";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isSheet && open && !dialog.open) {
      dialog.showModal();
    } else if ((!isSheet || !open) && dialog.open) {
      dialog.close();
    }
  }, [isSheet, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isSheet || "closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isPointerOutsideDialog(e, dialog);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isPointerOutsideDialog(e, dialog)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [isSheet]);

  if (variant === "sidebar") {
    if (!open) return null;
    return (
      <aside
        id={id}
        aria-labelledby={titleId}
        className="fixed top-16 right-4 bottom-4 z-20 hidden w-96 flex-col overflow-hidden rounded-2xl border border-black/15 bg-white/92 text-zinc-900 shadow-2xl backdrop-blur-md lg:flex dark:border-white/15 dark:bg-zinc-900/92 dark:text-zinc-100"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/10 px-5 py-3.5 dark:border-white/10">
          <h2 id={titleId} className="truncate text-base font-semibold">
            {title}
          </h2>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              title="Close panel"
              className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg px-2 py-1 text-sm opacity-70 transition hover:bg-black/5 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 [scrollbar-gutter:stable]">
          {children}
        </div>

        {footer ? (
          <div className="shrink-0 border-t border-black/10 px-5 py-3.5 dark:border-white/10">
            {footer}
          </div>
        ) : null}
      </aside>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={() => {
        if (open) onClose();
      }}
      className={`rwby-dialog m-auto mb-0 max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-black/15 bg-white p-0 text-zinc-900 shadow-2xl sm:mb-auto sm:rounded-2xl dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 ${SIZE_CLASSES[size]}`}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/10 px-5 py-3.5 dark:border-white/10">
          <h2 id={titleId} className="truncate text-base font-semibold">
            {title}
          </h2>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 cursor-pointer rounded-lg px-2.5 py-1 text-sm font-medium opacity-75 transition hover:bg-black/5 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:hover:bg-white/10"
            >
              Done
            </button>
          </div>
        </div>
        <div
          key={open ? "open" : "closed"}
          tabIndex={0}
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 ${
            footer ? "pb-4" : "pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-5"
          }`}
        >
          {open ? children : null}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-black/10 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 dark:border-white/10">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
