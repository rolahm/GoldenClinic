"use client";

import type { ReactNode } from "react";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ActionState, ErrorCode } from "@/server/action-state";
import { btn, type ButtonTone } from "@/components/styles";

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`grid content-start gap-1.5 text-sm ${className}`}>
      <span className="font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

export function SubmitButton({
  label,
  pendingLabel,
  tone = "primary",
  size = "md",
  icon,
  className = "",
}: {
  label: string;
  pendingLabel: string;
  tone?: ButtonTone;
  size?: "md" | "sm";
  icon?: ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={`${btn(tone, size)} ${className}`} disabled={pending}>
      {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {pending ? pendingLabel : label}
    </button>
  );
}

/**
 * Form bound to a server action. Shows the returned error inline and, when the
 * action finishes without one, emits `gc:done` so an enclosing sheet can close.
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations("errors");
  const [state, formAction, pending] = useActionState(action, null);
  const [dismissed, setDismissed] = useState<ActionState>(null);
  const form = useRef<HTMLFormElement>(null);
  const before = useRef<{ state: ActionState } | null>(null);

  useEffect(() => {
    if (pending) {
      if (!before.current) before.current = { state };
      return;
    }
    const started = before.current;
    before.current = null;
    // A successful action redirects and never returns a new state.
    if (started && started.state === state) {
      form.current?.dispatchEvent(new CustomEvent("gc:done", { bubbles: true }));
    }
  }, [pending, state]);

  const error = state?.error && state !== dismissed ? state.error : null;

  return (
    <form ref={form} action={formAction} className={className} onSubmit={() => setDismissed(state)}>
      {children}
      {error ? (
        <p
          role="alert"
          className="col-span-full flex items-center gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {t(error as ErrorCode)}
        </p>
      ) : null}
    </form>
  );
}
