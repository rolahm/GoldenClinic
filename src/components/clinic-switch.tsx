"use client";

import { ChevronDown, MapPin } from "lucide-react";
import { switchClinic } from "@/server/actions";

const pill =
  "relative inline-flex h-10 items-center gap-2 rounded-full border border-line bg-card ps-3 text-sm font-medium shadow-soft transition hover:border-gold-bright/70";

/** Branch picker that applies the choice as soon as it changes. */
export function ClinicSwitch({
  clinics,
  activeId,
  label,
}: {
  clinics: { id: string; name: string }[];
  activeId: string;
  label: string;
}) {
  if (clinics.length < 2) {
    return (
      <span className={`${pill} pe-4`}>
        <MapPin className="size-4 text-gold" aria-hidden />
        {clinics[0]?.name}
      </span>
    );
  }
  return (
    <form action={switchClinic}>
      <label className={pill}>
        <MapPin className="size-4 shrink-0 text-gold" aria-hidden />
        <span className="sr-only">{label}</span>
        <select
          key={activeId}
          name="clinicId"
          defaultValue={activeId}
          className="h-full max-w-36 appearance-none truncate bg-transparent pe-9 outline-none sm:max-w-none"
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          {clinics.map((clinic) => (
            <option key={clinic.id} value={clinic.id}>
              {clinic.name}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute end-3 size-4 text-muted" aria-hidden />
      </label>
    </form>
  );
}
