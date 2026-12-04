"use client";

import { useState, type ReactNode } from "react";
import { TrendingUp, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { STAFF_COLOR_KEYS, STAFF_COLORS, type StaffColor } from "@/lib/colors";
import type { Job } from "@/lib/permissions";
import { staffAction } from "@/server/actions";
import { controlClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";

export type StaffPerson = {
  membershipId: string;
  name: string;
  email: string;
  job: Job;
  /** What an owner also treats patients as, if anything. */
  worksAs: "" | "dentist" | "aesthetician";
  treatsBoth: boolean;
  displayTitle: string;
  color: StaffColor;
  seesMoney: boolean;
  seesRevenue: boolean;
  clinicIds: string[];
};

const JOBS: Job[] = ["secretary", "dentist", "aesthetician", "lab_coordinator", "owner"];

function Switch({
  name,
  checked,
  locked,
  onChange,
  icon,
  title,
  hint,
}: {
  name: string;
  checked: boolean;
  locked: boolean;
  onChange: (checked: boolean) => void;
  icon: ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <label
      className={`flex items-center gap-3 rounded-2xl border border-line bg-card p-3 transition has-checked:border-gold-bright has-checked:bg-gold-soft/60 ${
        locked ? "opacity-70" : "cursor-pointer"
      }`}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold [&>svg]:size-[18px]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        name={name}
        checked={checked}
        disabled={locked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-line transition peer-checked:bg-gold-bright peer-focus-visible:ring-4 peer-focus-visible:ring-gold-bright/25 after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-soft after:transition-transform peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5"
      />
    </label>
  );
}

export function StaffForm({
  clinics,
  person,
  freeColor,
}: {
  clinics: { id: string; name: string }[];
  person?: StaffPerson;
  /** Color offered to someone new: one nobody else has yet. */
  freeColor: StaffColor;
}) {
  const t = useTranslations("common");
  const [job, setJob] = useState<Job>(person?.job ?? "secretary");
  const [worksAs, setWorksAs] = useState(person?.worksAs ?? "");
  const [seesMoney, setSeesMoney] = useState(person ? person.seesMoney : true);
  const [seesRevenue, setSeesRevenue] = useState(person?.seesRevenue ?? false);
  const owner = job === "owner";
  const clinical = owner ? worksAs : job === "secretary" || job === "lab_coordinator" ? "" : job;
  const other = clinical === "dentist" ? "aesthetic" : "dental";

  const changeJob = (next: Job) => {
    setJob(next);
    // Sensible starting point for each role; the owner can still change it below.
    setSeesMoney(next === "secretary" || next === "owner");
    setSeesRevenue(next === "owner");
  };

  return (
    <ActionForm action={staffAction} className="grid gap-4 sm:grid-cols-2">
      {person ? <input type="hidden" name="membershipId" value={person.membershipId} /> : null}
      <Field label={t("name")}>
        <input className={controlClass} name="name" defaultValue={person?.name} required autoComplete="off" />
      </Field>
      <Field label={t("email")}>
        <input
          className={controlClass}
          type="email"
          name="email"
          dir="ltr"
          defaultValue={person?.email}
          required
          autoComplete="off"
        />
      </Field>
      <Field label={t("role")}>
        <select className={controlClass} name="job" value={job} onChange={(event) => changeJob(event.target.value as Job)}>
          {JOBS.map((item) => (
            <option key={item} value={item}>
              {t(item)}
            </option>
          ))}
        </select>
      </Field>
      {owner ? (
        <Field label={t("worksAs")}>
          <select
            className={controlClass}
            name="worksAs"
            value={worksAs}
            onChange={(event) => setWorksAs(event.target.value as StaffPerson["worksAs"])}
          >
            <option value="">{t("notTreating")}</option>
            <option value="dentist">{t("dentist")}</option>
            <option value="aesthetician">{t("aesthetician")}</option>
          </select>
        </Field>
      ) : null}
      {clinical ? (
        <>
          <Field label={t("displayTitle")}>
            <input className={controlClass} name="displayTitle" defaultValue={person?.displayTitle} />
          </Field>
          <label className="flex min-h-10 items-center gap-2.5 self-end rounded-xl border border-line bg-card px-3 text-sm font-medium transition has-checked:border-gold-bright has-checked:bg-gold-soft/60 sm:col-span-2">
            <input type="checkbox" name="treatsBoth" defaultChecked={person?.treatsBoth} />
            {t("alsoTreats", { department: t(other) })}
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium text-muted">{t("color")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {STAFF_COLOR_KEYS.map((key, index) => (
                <label
                  key={key}
                  className="grid size-9 cursor-pointer place-items-center rounded-full border-2 border-transparent transition has-checked:border-foreground has-focus-visible:ring-4 has-focus-visible:ring-gold-bright/25"
                >
                  <input
                    type="radio"
                    name="color"
                    value={key}
                    defaultChecked={key === (person?.color ?? freeColor)}
                    aria-label={`${t("color")} ${index + 1}`}
                    className="sr-only"
                  />
                  <span aria-hidden className="size-6 rounded-full" style={{ backgroundColor: STAFF_COLORS[key].solid }} />
                </label>
              ))}
              <span className="text-xs text-muted">{t("colorHint")}</span>
            </div>
          </fieldset>
        </>
      ) : null}

      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium text-muted">{t("permissions")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Switch
            name="seesMoney"
            checked={owner || seesMoney}
            locked={owner}
            onChange={setSeesMoney}
            icon={<Wallet aria-hidden />}
            title={t("permMoney")}
            hint={t("permMoneyHint")}
          />
          <Switch
            name="seesRevenue"
            checked={owner || seesRevenue}
            locked={owner}
            onChange={setSeesRevenue}
            icon={<TrendingUp aria-hidden />}
            title={t("permRevenue")}
            hint={t("permRevenueHint")}
          />
        </div>
        {owner ? <p className="mt-1.5 text-xs text-muted">{t("ownerSeesAll")}</p> : null}
      </fieldset>

      {owner && !clinical ? (
        <p className="rounded-xl bg-sunken px-3 py-2 text-sm text-muted sm:col-span-2">
          {t("branches")}: {t("allBranches")}
        </p>
      ) : (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium text-muted">{t("branches")}</legend>
          <div className="flex flex-wrap gap-2">
            {clinics.map((clinic) => (
              <label
                key={clinic.id}
                className="flex min-h-10 items-center gap-2.5 rounded-xl border border-line bg-card px-3 text-sm font-medium transition has-checked:border-gold-bright has-checked:bg-gold-soft/60"
              >
                <input
                  type="checkbox"
                  name="clinicId"
                  value={clinic.id}
                  defaultChecked={person?.clinicIds.includes(clinic.id)}
                />
                {clinic.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="sm:col-span-2">
        <SubmitButton
          label={person ? t("save") : t("add")}
          pendingLabel={t("saving")}
          className="w-full sm:w-auto"
        />
      </div>
    </ActionForm>
  );
}
