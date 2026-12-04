"use client";

import { useEffect, useState } from "react";
import { PRICE_EVENT } from "@/lib/money";
import { controlClass, controlLargeClass } from "@/components/styles";
import { Field } from "@/components/ui";

export type PriceOption = {
  /** Ledger id of the charge. */
  id: string;
  label: string;
  /** What the treatment costs this patient now, in minor units. */
  amount: number;
  /** List price and what is already paid, ready to show under the amount. */
  hint: string;
};

/**
 * Which billed treatment gets another price for this patient, and the new
 * price. Picking a treatment fills in what it costs now.
 */
export function PriceFields({
  groups,
  initial,
  labels,
}: {
  /** Billed treatments, grouped under a heading such as the department. */
  groups: { label: string; options: PriceOption[] }[];
  /** Charge picked to begin with. */
  initial: string;
  labels: { target: string; price: string };
}) {
  const options = groups.flatMap((group) => group.options);
  const major = (minor: number) => (minor / 100).toFixed(2);
  const find = (id: string) => options.find((option) => option.id === id);
  const [target, setTarget] = useState(initial);
  const [amount, setAmount] = useState(() => {
    const option = find(initial);
    return option ? major(option.amount) : "";
  });
  const pick = (id: string) => {
    const option = find(id);
    if (!option) return;
    setTarget(id);
    setAmount(major(option.amount));
  };

  useEffect(() => {
    // A pencil next to a treatment opens the sheet on that treatment.
    const open = (event: Event) => {
      const id = (event as CustomEvent<string | undefined>).detail;
      const option = groups.flatMap((group) => group.options).find((item) => item.id === id);
      if (!option) return;
      setTarget(option.id);
      setAmount((option.amount / 100).toFixed(2));
    };
    window.addEventListener(PRICE_EVENT, open);
    return () => window.removeEventListener(PRICE_EVENT, open);
  }, [groups]);

  return (
    <>
      <Field label={labels.target}>
        <select className={controlClass} name="chargeId" required value={target} onChange={(event) => pick(event.target.value)}>
          {groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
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
        <span className="tabular text-xs text-muted">{find(target)?.hint}</span>
      </Field>
    </>
  );
}
