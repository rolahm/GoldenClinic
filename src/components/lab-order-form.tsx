"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LAB_WORK_TYPES } from "@/lib/lab";
import { createLabOrderAction } from "@/server/lab-actions";
import { PatientPicker } from "@/components/pickers";
import { controlClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";

/** Opens a new lab order: who it is for, what is being made and where. */
export function LabOrderForm({
  patients,
  doctors,
  labNames,
  defaultDoctorId,
}: {
  patients: { id: string; fullName: string; phone: string }[];
  /** Dentists the order can be for. */
  doctors: { membershipId: string; name: string; title: string }[];
  /** Labs used before, offered while typing. */
  labNames: string[];
  defaultDoctorId: string;
}) {
  const t = useTranslations("lab");
  const common = useTranslations("common");
  const [patientId, setPatientId] = useState("");

  return (
    <ActionForm action={createLabOrderAction} className="grid gap-4 sm:grid-cols-2">
      <PatientPicker
        label={t("patient")}
        name="patientId"
        patients={patients}
        value={patientId}
        onChange={setPatientId}
        className="sm:col-span-2"
      />
      <Field label={t("doctor")}>
        <select className={controlClass} name="clinicianMembershipId" defaultValue={defaultDoctorId} required>
          {doctors.map((doctor) => (
            <option key={doctor.membershipId} value={doctor.membershipId}>
              {`${doctor.title} ${doctor.name}`.trim()}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("workType")}>
        <select className={controlClass} name="workType" defaultValue={LAB_WORK_TYPES[0]} required>
          {LAB_WORK_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`work.${type}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("labName")} className="sm:col-span-2">
        <input className={controlClass} name="labName" list="lab-names" required autoComplete="off" />
        <datalist id="lab-names">
          {labNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>
      <Field label={t("sentAt")}>
        <input className={controlClass} type="date" name="sentAt" />
      </Field>
      <Field label={t("expectedAt")}>
        <input className={controlClass} type="date" name="expectedAt" />
      </Field>
      <Field label={common("notes")} className="sm:col-span-2">
        <VoiceField name="notes" multiline rows={2} placeholder={t("notesHint")} />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton label={t("newOrder")} pendingLabel={common("saving")} className="w-full sm:w-auto" />
      </div>
    </ActionForm>
  );
}
