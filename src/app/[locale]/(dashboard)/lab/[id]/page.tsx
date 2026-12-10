import { notFound } from "next/navigation";
import { Check, ChevronRight, CircleAlert, FlaskConical, History, Pencil, RefreshCw } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import { canUpdateLab, isLabOverdue, LAB_STATUSES, LAB_WORK_TYPES } from "@/lib/lab";
import { canSeeClinic } from "@/lib/permissions";
import { formatDate, formatDay, formatTime, todayInZone } from "@/lib/time";
import { Card, StatusBadge } from "@/components/bits";
import { Sheet } from "@/components/sheet";
import { btn, controlClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";
import { getLabOrder } from "@/server/lab";
import { labStatusAction, updateLabOrderAction } from "@/server/lab-actions";

export const instant = false;

export default async function LabOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  const order = await getLabOrder(actor, id);
  if (!order) notFound();

  const t = await getTranslations("lab");
  const common = await getTranslations("common");
  const locale = await getLocale();
  const zone = actor.activeClinic.timezone;
  const updates = canUpdateLab(actor);
  const late = isLabOverdue(order, todayInZone(zone));
  const facts: [string, string][] = [
    [t("patient"), order.patientName],
    [t("doctor"), order.clinicianName],
    [common("branch"), order.clinicName],
    [t("workType"), t(`work.${order.workType}`)],
    [t("labName"), order.labName],
    [t("sentAt"), order.sentAt ? formatDay(order.sentAt, locale) : t("notSent")],
    [t("expectedAt"), order.expectedAt ? formatDay(order.expectedAt, locale) : "—"],
  ];

  return (
    <>
      <Link href="/lab" className={`${btn("quiet", "sm")} w-fit`}>
        <ChevronRight className="size-3.5 ltr:-scale-x-100" aria-hidden />
        {t("back")}
      </Link>

      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gold-soft text-gold">
          <FlaskConical className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight lg:text-4xl">
            {t(`work.${order.workType}`)} · {order.patientName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {t("orderNumber")} <bdi className="tabular font-semibold text-foreground">{order.code}</bdi>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {late ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
              <CircleAlert className="size-3.5" aria-hidden />
              {t("overdue")}
            </span>
          ) : null}
          <StatusBadge status={order.status} label={t(`status.${order.status}`)} />
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Card
            title={t("details")}
            icon={<FlaskConical aria-hidden />}
            action={
              updates ? (
                <Sheet
                  title={t("editOrder")}
                  description={order.code}
                  triggerClassName={btn("soft", "sm")}
                  trigger={
                    <>
                      <Pencil className="size-3.5" aria-hidden />
                      {common("edit")}
                    </>
                  }
                >
                  <ActionForm action={updateLabOrderAction} className="grid gap-4 sm:grid-cols-2">
                    <input type="hidden" name="labOrderId" value={order.id} />
                    <Field label={t("workType")}>
                      <select className={controlClass} name="workType" defaultValue={order.workType}>
                        {LAB_WORK_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {t(`work.${type}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t("labName")}>
                      <input className={controlClass} name="labName" defaultValue={order.labName} required />
                    </Field>
                    <Field label={t("sentAt")}>
                      <input className={controlClass} type="date" name="sentAt" defaultValue={order.sentAt ?? ""} />
                    </Field>
                    <Field label={t("expectedAt")}>
                      <input className={controlClass} type="date" name="expectedAt" defaultValue={order.expectedAt ?? ""} />
                    </Field>
                    <Field label={common("notes")} className="sm:col-span-2">
                      <VoiceField name="notes" multiline rows={3} defaultValue={order.notes} />
                    </Field>
                    <div className="sm:col-span-2">
                      <SubmitButton label={common("save")} pendingLabel={common("saving")} className="w-full sm:w-auto" />
                    </div>
                  </ActionForm>
                </Sheet>
              ) : null
            }
          >
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-muted">{label}</dt>
                  <dd className={`font-semibold ${label === t("expectedAt") && late ? "text-danger" : ""}`}>{value}</dd>
                </div>
              ))}
              {order.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-muted">{common("notes")}</dt>
                  <dd className="whitespace-pre-wrap">{order.notes}</dd>
                </div>
              ) : null}
            </dl>
            {canSeeClinic(actor) ? (
              <Link href={`/patients/${order.patientId}`} className={`${btn("ghost", "sm")} mt-4`}>
                {common("openFile")}
              </Link>
            ) : null}
          </Card>

          {updates ? (
            <Card title={t("changeStatus")} icon={<RefreshCw aria-hidden />}>
              <ActionForm action={labStatusAction} className="grid gap-4">
                <input type="hidden" name="labOrderId" value={order.id} />
                <fieldset>
                  <legend className="sr-only">{t("changeStatus")}</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {LAB_STATUSES.filter((status) => status !== order.status).map((status) => (
                      <label
                        key={status}
                        className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-card px-2 text-center text-sm font-semibold text-muted transition has-checked:border-gold-bright has-checked:bg-gold-soft has-checked:text-gold has-focus-visible:ring-4 has-focus-visible:ring-gold-bright/20"
                      >
                        <input type="radio" name="status" value={status} className="sr-only" required />
                        {t(`status.${status}`)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Field label={t("statusNote")}>
                  <VoiceField name="note" />
                </Field>
                <div>
                  <SubmitButton
                    label={t("update")}
                    pendingLabel={common("saving")}
                    icon={<Check className="size-4" aria-hidden />}
                    className="w-full sm:w-auto"
                  />
                </div>
              </ActionForm>
            </Card>
          ) : (
            <p className="rounded-2xl bg-sunken px-4 py-3 text-sm text-muted">{t("readOnly")}</p>
          )}
        </div>

        <Card
          title={t("history")}
          icon={<History aria-hidden />}
          action={<span className="tabular text-sm font-semibold text-faint">{order.events.length}</span>}
        >
          {/* Newest first; every row stays for good. */}
          <ol className="grid gap-0">
            {[...order.events].reverse().map((event, index, all) => (
              <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
                {index < all.length - 1 ? (
                  <span aria-hidden className="absolute start-[5px] top-4 bottom-0 w-px bg-line" />
                ) : null}
                <span
                  aria-hidden
                  className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${
                    index === 0 ? "border-gold-bright bg-gold-bright" : "border-line bg-card"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    {event.fromStatus ? (
                      <>
                        <span className="font-medium text-muted">{t(`status.${event.fromStatus}`)}</span>
                        <ChevronRight className="size-3.5 text-faint rtl:-scale-x-100" aria-hidden />
                        <StatusBadge status={event.toStatus} label={t(`status.${event.toStatus}`)} />
                      </>
                    ) : (
                      <>
                        {t("created")}
                        <StatusBadge status={event.toStatus} label={t(`status.${event.toStatus}`)} />
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    <bdi className="tabular">{formatDate(event.createdAt, zone, locale)}</bdi>{" "}
                    <bdi className="tabular">{formatTime(event.createdAt, zone)}</bdi>
                    {event.changedByName ? ` · ${t("by", { name: event.changedByName })}` : ""}
                  </p>
                  {event.note ? <p className="mt-1 text-sm whitespace-pre-wrap">{event.note}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
