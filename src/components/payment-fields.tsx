"use client";

import { useState } from "react";
import { controlClass, controlLargeClass } from "@/components/styles";
import { Field } from "@/components/ui";

export type PayOption = {
  /** Ledger id of the charge. */
  id: string;
  label: string;
  /** What is still owed on it, in minor units. */
  left: number;
};

/**
 * What a payment is for, and how much. Every payment is for one unpaid
 * treatment; picking it fills in what is left on it.
 */
export function PaymentFields({
  groups,
  initial,
  labels,
}: {
  /** Unpaid charges, grouped under a heading such as the department. */
  groups: { label: string; options: PayOption[] }[];
  /** Charge picked to begin with. */
  initial: string;
  labels: { target: string; amount: string };
}) {
  const options = groups.flatMap((group) => group.options);
  const major = (minor: number) => (minor / 100).toFixed(2);
  const leftOn = (id: string) => options.find((option) => option.id === id)?.left;
  const [target, setTarget] = useState(initial);
  const [amount, setAmount] = useState(() => {
    const left = leftOn(initial);
    return left === undefined ? "" : major(left);
  });

  return (
    <>
      <Field label={labels.target}>
        <select
          className={controlClass}
          name="chargeId"
          required
          value={target}
          onChange={(event) => {
            const left = leftOn(event.target.value);
            setTarget(event.target.value);
            setAmount(left === undefined ? "" : major(left));
          }}
        >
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
      <Field label={labels.amount}>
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
      </Field>
    </>
  );
}
