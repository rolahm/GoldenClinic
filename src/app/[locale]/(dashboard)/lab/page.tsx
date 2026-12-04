import { CalendarClock, ChevronRight, CircleAlert, FlaskConical, PackageCheck, Plus, Send } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import {
  canCreateLabOrder,
  canSeeLab,
  isLabOverdue,
  LAB_CLOSED,
  LAB_READY,
  seesAllLabOrders,
} from "@/lib/lab";
import { formatDay, todayInZone } from "@/lib/time";
import { Avatar, EmptyState, Forbidden, PageHeader, Segments, Stat, StatusBadge } from "@/components/bits";
import { LabOrderForm } from "@/components/lab-order-form";
import { Sheet } from "@/components/sheet";
import { btn, iconButtonClass } from "@/components/styles";
import { listLabDoctors, listLabNames, listLabOrders, listLabPatients } from "@/server/lab";

export const instant = false;

const VIEWS = ["open", "ready", "closed", "all"] as const;
type View = (typeof VIEWS)[number];

export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  const common = await getTranslations("common");
  if (!canSeeLab(actor)) return <Forbidden message={common("forbidden")} />;
  const t = await getTranslations("lab");
  const locale = await getLocale();
  const asked = (await searchParams).show;
  const view: View = VIEWS.find((item) => item === (Array.isArray(asked) ? asked[0] : asked)) ?? "open";

  const creates = canCreateLabOrder(actor);
  const [orders, doctors, patients, labNames] = await Promise.all([
    listLabOrders(actor),
    creates ? listLabDoctors(actor) : Promise.resolve([]),
    creates ? listLabPatients(actor) : Promise.resolve([]),
    creates ? listLabNames(actor) : Promise.resolve([]),
  ]);
  const today = todayInZone(actor.activeClinic.timezone);
  const open = orders.filter((order) => !LAB_CLOSED.includes(order.status));
  const ready = orders.filter((order) => LAB_READY.includes(order.status));
  const overdue = orders.filter((order) => isLabOverdue(order, today));
  const shown =
    view === "open"
      ? open
      : view === "ready"
        ? ready
        : view === "closed"
          ? orders.filter((order) => LAB_CLOSED.includes(order.status))
          : orders;
  // A dentist opens orders in their own name; the others start from the first dentist in the list.
  const ownDoctor = doctors.find((doctor) => doctor.membershipId === actor.membershipId);

  return (
    <>
      <PageHeader title={t("title")} subtitle={seesAllLabOrders(actor) ? undefined : t("onlyOwn")}>
        {creates && doctors.length > 0 ? (
          <Sheet
            title={t("newOrder")}
            triggerClassName={btn("primary")}
            trigger={
              <>
                <Plus className="size-4" aria-hidden />
                {t("newOrder")}
              </>
            }
          >
            <LabOrderForm
              patients={patients}
              doctors={doctors}
              labNames={labNames}
              defaultDoctorId={(ownDoctor ?? doctors[0]).membershipId}
            />
          </Sheet>
        ) : null}
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t("openCount")} value={open.length} icon={<Send aria-hidden />} tone="info" />
        <Stat label={t("readyCount")} value={ready.length} icon={<PackageCheck aria-hidden />} tone="ok" />
        <Stat label={t("overdueCount")} value={overdue.length} icon={<CalendarClock aria-hidden />} tone="danger" />
      </div>

      <Segments
        label={t("title")}
        items={VIEWS.map((item) => ({
          href: item === "open" ? "/lab" : `/lab?show=${item}`,
          label: t(`show.${item}`),
          active: item === view,
        }))}
      />

      {shown.length === 0 ? (
        <EmptyState icon={<FlaskConical aria-hidden />} title={t("empty")} />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
          {shown.map((order) => {
            const late = isLabOverdue(order, today);
            return (
              <li key={order.id} className="border-b border-line last:border-b-0">
                <Link
                  href={`/lab/${order.id}`}
                  className="group flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 transition hover:bg-gold-soft/30 sm:px-5"
                >
                  <span className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                    <Avatar name={order.patientName} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:text-gold">
                        {t(`work.${order.workType}`)} · {order.patientName}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        <bdi className="tabular">{order.code}</bdi> · {order.labName} · {order.clinicianName} ·{" "}
                        {order.clinicName}
                      </span>
                    </span>
                  </span>
                  <span className="grid gap-0.5 text-xs text-muted">
                    <span>
                      {t("sentAt")}:{" "}
                      <span className="tabular font-medium text-foreground">
                        {order.sentAt ? formatDay(order.sentAt, locale) : t("notSent")}
                      </span>
                    </span>
                    <span>
                      {t("expectedAt")}:{" "}
                      <span className={`tabular font-medium ${late ? "text-danger" : "text-foreground"}`}>
                        {order.expectedAt ? formatDay(order.expectedAt, locale) : "—"}
                      </span>
                    </span>
                  </span>
                  <span className="ms-auto flex items-center gap-2">
                    {late ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
                        <CircleAlert className="size-3.5" aria-hidden />
                        {t("overdue")}
                      </span>
                    ) : null}
                    <StatusBadge status={order.status} label={t(`status.${order.status}`)} />
                    <span className={iconButtonClass} aria-hidden>
                      <ChevronRight className="size-4 rtl:-scale-x-100" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
