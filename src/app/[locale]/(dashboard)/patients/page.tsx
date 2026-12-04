import { ChevronRight, IdCard, Phone, Search, UserPlus, Users, X } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import { canManageFrontDesk, canSeeClinic } from "@/lib/permissions";
import { Avatar, EmptyState, Forbidden, PageHeader } from "@/components/bits";
import { Sheet } from "@/components/sheet";
import { btn, controlClass, searchClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";
import { savePatientAction } from "@/server/actions";
import { listPatients } from "@/server/patients";

export const instant = false;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  const t = await getTranslations("common");
  if (!canSeeClinic(actor)) return <Forbidden message={t("forbidden")} />;
  const query = one((await searchParams).q);
  const rows = await listPatients(actor, query);
  const desk = canManageFrontDesk(actor);

  return (
    <>
      <PageHeader title={t("patients")} subtitle={t("patientsCount", { count: rows.length })}>
        {desk ? (
          <Sheet
            title={t("newPatient")}
            triggerClassName={btn("primary")}
            trigger={
              <>
                <UserPlus className="size-4" aria-hidden />
                {t("newPatient")}
              </>
            }
          >
            <ActionForm action={savePatientAction} className="grid gap-4 sm:grid-cols-2">
              <Field label={t("name")}><input className={controlClass} name="fullName" required autoComplete="off" /></Field>
              <Field label={t("phone")}><input className={controlClass} name="phone" type="tel" dir="ltr" required autoComplete="off" /></Field>
              <Field label={t("nationalId")}><input className={controlClass} name="nationalId" dir="ltr" autoComplete="off" /></Field>
              <Field label={t("birthDate")}><input className={controlClass} type="date" name="birthDate" /></Field>
              <Field label={t("gender")}>
                <select className={controlClass} name="gender" defaultValue="">
                  <option value="">{t("unspecified")}</option>
                  <option value="female">{t("female")}</option>
                  <option value="male">{t("male")}</option>
                </select>
              </Field>
              <Field label={t("notes")} className="sm:col-span-2">
                <VoiceField name="notes" multiline rows={2} />
              </Field>
              <div className="sm:col-span-2">
                <SubmitButton label={t("save")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
              </div>
            </ActionForm>
          </Sheet>
        ) : null}
      </PageHeader>

      <form className="relative">
        <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-faint" aria-hidden />
        <input
          className={searchClass}
          name="q"
          type="search"
          defaultValue={query}
          placeholder={`${t("search")} · ${t("name")} · ${t("phone")}`}
          aria-label={t("search")}
        />
        {query ? (
          <Link
            href="/patients"
            aria-label={t("clear")}
            title={t("clear")}
            className="absolute end-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:bg-sunken hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </Link>
        ) : null}
      </form>

      {rows.length === 0 ? (
        <EmptyState icon={<Users aria-hidden />} title={t("empty")} />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
          {rows.map((row) => (
            <li key={row.id} className="border-b border-line last:border-b-0">
              <Link
                href={`/patients/${row.id}`}
                className="group flex items-center gap-4 px-4 py-3 transition hover:bg-gold-soft/40 sm:px-5"
              >
                <Avatar name={row.fullName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold group-hover:text-gold">{row.fullName}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="size-3.5" aria-hidden />
                      <span dir="ltr">{row.phone}</span>
                    </span>
                    {row.nationalId ? (
                      <span className="inline-flex items-center gap-1.5">
                        <IdCard className="size-3.5" aria-hidden />
                        <span dir="ltr">{row.nationalId}</span>
                      </span>
                    ) : null}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:text-gold rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
