"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FDI_LOWER, FDI_UPPER, PLAN_EVENT } from "@/lib/teeth";
import { controlClass } from "@/components/styles";
import { Field } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";

/**
 * What goes into a new treatment-plan line. Opened from a tooth on the chart,
 * it starts on that tooth.
 */
export function PlanFields({
  services,
  packages,
}: {
  services: { id: string; name: string }[];
  packages: { id: string; name: string }[];
}) {
  const t = useTranslations("common");
  const [tooth, setTooth] = useState("");

  useEffect(() => {
    // The chart opens the sheet for one tooth; the card's own button opens it with none.
    const open = (event: Event) => setTooth((event as CustomEvent<string | undefined>).detail ?? "");
    window.addEventListener(PLAN_EVENT, open);
    return () => window.removeEventListener(PLAN_EVENT, open);
  }, []);

  return (
    <>
      <Field label={t("tooth")}>
        <select
          className={`${controlClass} tabular`}
          name="toothFdi"
          value={tooth}
          onChange={(event) => setTooth(event.target.value)}
        >
          <option value="">—</option>
          <optgroup label={t("upperJaw")}>
            {FDI_UPPER.map((fdi) => (
              <option key={fdi} value={fdi}>
                {fdi}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("lowerJaw")}>
            {FDI_LOWER.map((fdi) => (
              <option key={fdi} value={fdi}>
                {fdi}
              </option>
            ))}
          </optgroup>
        </select>
      </Field>
      <Field label={t("service")}>
        <select className={controlClass} name="serviceId" defaultValue="">
          <option value="">—</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </select>
      </Field>
      {packages.length > 0 ? (
        <Field label={t("packages")} className="sm:col-span-2">
          <select className={controlClass} name="packageId" defaultValue="">
            <option value="">—</option>
            {packages.map((pack) => (
              <option key={pack.id} value={pack.id}>
                {pack.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={t("notes")} className="sm:col-span-2">
        <VoiceField name="notes" />
      </Field>
    </>
  );
}
