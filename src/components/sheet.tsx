"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * Button that opens a modal: a bottom sheet on phones, a centered card on larger
 * screens. It closes on backdrop click, Escape, link navigation, a finished
 * `ActionForm` (`gc:done`), or a submitted form marked `data-sheet-close`.
 * With `openOn`, that window event opens it too, so other buttons on the page can;
 * such a sheet may leave out its own button.
 */
/** Opens a sheet that listens for `event`, telling what is inside it which item it is about. */
export function OpenSheetButton({
  event,
  detail,
  label,
  className,
  children,
}: {
  event: string;
  detail: string;
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new CustomEvent(event, { detail }))}
    >
      {children}
    </button>
  );
}

export function Sheet({
  trigger,
  triggerClassName,
  triggerLabel,
  title,
  description,
  defaultOpen = false,
  wide = false,
  openOn,
  children,
}: {
  trigger?: ReactNode;
  triggerClassName?: string;
  triggerLabel?: string;
  title: string;
  description?: string;
  defaultOpen?: boolean;
  wide?: boolean;
  openOn?: string;
  children: ReactNode;
}) {
  const t = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const close = () => node.close();
    node.addEventListener("gc:done", close);
    if (defaultOpen && !node.open) node.showModal();
    return () => node.removeEventListener("gc:done", close);
  }, [defaultOpen]);

  useEffect(() => {
    if (!openOn) return;
    const open = () => {
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    window.addEventListener(openOn, open);
    return () => window.removeEventListener(openOn, open);
  }, [openOn]);

  return (
    <>
      {trigger ? (
        <button
          type="button"
          className={triggerClassName}
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          // Going through the event lets whatever is inside the sheet hear about the opening too.
          onClick={() => (openOn ? window.dispatchEvent(new CustomEvent(openOn)) : dialog.current?.showModal())}
        >
          {trigger}
        </button>
      ) : null}
      <dialog
        ref={dialog}
        aria-label={title}
        className={`mx-0 mt-auto mb-0 w-full max-w-full overflow-hidden rounded-t-3xl bg-card p-0 text-start text-foreground shadow-lift open:animate-sheet sm:m-auto sm:rounded-3xl ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target === event.currentTarget || target.closest("a[href]")) event.currentTarget.close();
        }}
        onSubmit={(event) => {
          if ((event.target as HTMLElement).closest("[data-sheet-close]")) event.currentTarget.close();
        }}
      >
        <div className="flex max-h-[92dvh] flex-col">
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden />
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold">{title}</h2>
              {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
            </div>
            <button
              type="button"
              aria-label={t("close")}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-sunken hover:text-foreground"
              onClick={() => dialog.current?.close()}
            >
              <X className="size-5" aria-hidden />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      </dialog>
    </>
  );
}
