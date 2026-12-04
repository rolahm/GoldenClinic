"use client";

import { useEffect, useState } from "react";
import { VISIT_EVENT } from "@/lib/calendar";
import { controlClass, controlLargeClass } from "@/components/styles";
import { Field } from "@/components/ui";

const STATUSES = ["confirmed", "postponed", "arrived", "no_show", "cancelled"] as const;
type Status = (typeof STATUSES)[number];

export type VisitOption = {
  /** Appointment id. */
  id: string;
  /** What the visit is for, then when, with whom and where. */
  title: string;
  when: string;
  status: Status;
  /** Start of the visit as a `datetime-local` value, for postponing it. */
  startsAtLocal: string;
  /** What it costs this patient, in minor units; null for a package session, which has no price of its own. */
  price: number | null;
  /** List price and what is paid, ready to show under the price. */
  hint: string;
  /** Whether its status can be changed from here. */
  canStatus: boolean;
};

/**
 * One visit of the patient: its status and what it costs this patient. Which
 * visit it is comes with the event that opens the sheet.
 */
export function VisitFields({
  visits,
  canPrice,
  labels,
}: {
  visits: VisitOption[];
  /** Whether prices may be seen and changed. */
  canPrice: boolean;
  labels: {
    status: string;
    price: string;
    date: string;
    /** Shown instead of a price for a package session. */
    packageSession: string;
    /** Shown instead of the status choices for a visit at another branch. */
    otherBranch: string;
    statuses: Record<Status, string>;
  };
}) {
  const [id, setId] = useState("");
  const [status, setStatus] = useState<Status>("confirmed");
  const [startsAt, setStartsAt] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    const open = (event: Event) => {
      const picked = visits.find((item) => item.id === (event as CustomEvent<string | undefined>).detail);
      if (!picked) return;
      setId(picked.id);
      setStatus(picked.status);
      setStartsAt(picked.startsAtLocal);
      setAmount(picked.price === null ? "" : (picked.price / 100).toFixed(2));
    };
    window.addEventListener(VISIT_EVENT, open);
    return () => window.removeEventListener(VISIT_EVENT, open);
  }, [visits]);

  const visit = visits.find((item) => item.id === id);
  if (!visit) return null;
  // The status is only sent when it changes, or when a postponed visit gets another date.
  const moved = status === "postponed" && startsAt !== visit.startsAtLocal;
  const sendStatus = visit.canStatus && (status !== visit.status || moved);

  return (
    <>
      <input type="hidden" name="appointmentId" value={visit.id} />
      <div className="rounded-xl bg-sunken px-3 py-2">
        <p className="text-sm font-semibold">{visit.title}</p>
        <p className="text-xs text-muted">{visit.when}</p>
      </div>
      {visit.canStatus ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">{labels.status}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {STATUSES.map((item) => (
              <label
                key={item}
                className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-card px-2 text-center text-sm font-semibold text-muted transition has-checked:border-gold-bright has-checked:bg-gold-soft has-checked:text-gold has-focus-visible:ring-4 has-focus-visible:ring-gold-bright/20"
              >
                <input
                  type="radio"
                  // Not read by the server: the status is only sent when it changes.
                  name="statusPick"
                  className="sr-only"
                  checked={status === item}
                  onChange={() => setStatus(item)}
                />
                {labels.statuses[item]}
              </label>
            ))}
          </div>
          {sendStatus ? <input type="hidden" name="status" value={status} /> : null}
        </fieldset>
      ) : (
        <p className="text-sm text-muted">
          {labels.status}: <span className="font-semibold text-foreground">{labels.statuses[visit.status]}</span>
          <span className="block text-xs">{labels.otherBranch}</span>
        </p>
      )}
      {visit.canStatus && status === "postponed" ? (
        <Field label={labels.date}>
          <input
            className={controlClass}
            type="datetime-local"
            name="startsAt"
            required
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </Field>
      ) : null}
      {visit.price === null ? (
        <p className="text-sm text-muted">{labels.packageSession}</p>
      ) : canPrice ? (
        <Field label={labels.price}>
          <input
            className={`${controlLargeClass} tabular`}
            name="amount"
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
          <span className="tabular text-xs text-muted">{visit.hint}</span>
        </Field>
      ) : null}
    </>
  );
}
