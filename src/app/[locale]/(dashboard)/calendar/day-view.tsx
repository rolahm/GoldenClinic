import type { ReactNode } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarX,
  Check,
  CircleCheck,
  DoorOpen,
  FileText,
  Hourglass,
  Phone,
  UserX,
  X,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { staffColor } from "@/lib/colors";
import { formatTime, toDatetimeLocalValue } from "@/lib/time";
import { Avatar, DeptBadge, EmptyState, Stat, StatusBadge } from "@/components/bits";
import { AutoSubmitSelect } from "@/components/pickers";
import { Sheet } from "@/components/sheet";
import { btn, controlClass } from "@/components/styles";
import { Field } from "@/components/ui";
import type { AppointmentStatus, listSchedule } from "@/server/appointments";
import type { DepartmentKind } from "@/lib/permissions";
import { appointmentRoomAction, statusAction } from "@/server/actions";

export type Visit = Awaited<ReturnType<typeof listSchedule>>[number];

export async function DayView({
  visits,
  zone,
  desk,
  rooms,
  returnTo,
}: {
  visits: Visit[];
  zone: string;
  desk: boolean;
  /** Rooms of this branch; the desk can move an appointment between them. */
  rooms: { id: string; name: string; departmentKind: DepartmentKind }[];
  returnTo: string;
}) {
  const t = await getTranslations("common");
  const count = (...statuses: AppointmentStatus[]) =>
    visits.filter((visit) => statuses.includes(visit.status)).length;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("appointments")} value={visits.length} icon={<CalendarDays aria-hidden />} />
        <Stat label={t("waiting")} value={count("confirmed", "postponed")} icon={<Hourglass aria-hidden />} tone="info" />
        <Stat label={t("arrived")} value={count("arrived")} icon={<CircleCheck aria-hidden />} tone="ok" />
        <Stat label={t("no_show")} value={count("no_show")} icon={<UserX aria-hidden />} tone="danger" />
      </div>

      {visits.length === 0 ? (
        <EmptyState icon={<CalendarX aria-hidden />} title={t("noAppointments")} />
      ) : (
        <div className="grid gap-3">
          {visits.map((visit) => {
            const closed = visit.status === "cancelled" || visit.status === "no_show";
            const open = visit.status === "confirmed" || visit.status === "postponed";
            const tone = staffColor(visit.clinicianColor, visit.clinicianMembershipId);
            const places = rooms.filter((room) => room.departmentKind === visit.departmentKind);
            // A room that was removed since still shows on the appointments that used it.
            const known = places.some((room) => room.id === visit.roomId);
            return (
              <article
                key={visit.id}
                className={`flex gap-4 rounded-3xl border border-line bg-card p-4 shadow-soft sm:p-5 ${closed ? "opacity-70" : ""}`}
              >
                <div className="flex shrink-0 gap-3">
                  <div className="tabular w-12 text-center">
                    <p className="text-lg leading-tight font-semibold">{formatTime(visit.startsAt, zone)}</p>
                    <p className="text-xs text-faint">{formatTime(visit.endsAt, zone)}</p>
                  </div>
                  {/* The bar carries the color of whoever is treating. */}
                  <span aria-hidden className="w-1.5 rounded-full" style={{ backgroundColor: tone.solid }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={`/patients/${visit.patientId}`} className="group flex min-w-0 items-center gap-3">
                      <Avatar name={visit.patientName} size="sm" />
                      <span className="min-w-0">
                        <span className={`block truncate font-semibold group-hover:text-gold ${closed ? "line-through" : ""}`}>
                          {visit.patientName}
                        </span>
                        <span className="flex items-center gap-1.5 text-sm font-medium" style={{ color: tone.solid }}>
                          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tone.solid }} />
                          <span className="truncate">{visit.clinicianName}</span>
                        </span>
                      </span>
                    </Link>
                    <StatusBadge status={visit.status} label={t(visit.status)} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
                    <DeptBadge kind={visit.departmentKind} label={t(visit.departmentKind)} />
                    {visit.serviceName ? <span>{visit.serviceName}</span> : null}
                    {visit.patientPackageId ? (
                      <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-semibold text-gold">
                        {t("packageSession")}
                      </span>
                    ) : null}
                    {desk && !closed && places.length > 0 ? (
                      <AutoSubmitSelect
                        action={appointmentRoomAction}
                        fields={{ appointmentId: visit.id, returnTo }}
                        name="roomId"
                        label={t("room")}
                        icon={<DoorOpen aria-hidden />}
                        value={visit.roomId ?? ""}
                        options={[
                          { value: "", label: t("noRoom") },
                          ...(visit.roomId && !known ? [{ value: visit.roomId, label: visit.roomName ?? "" }] : []),
                          ...places.map((room) => ({ value: room.id, label: room.name })),
                        ]}
                      />
                    ) : visit.roomName ? (
                      <span className="inline-flex items-center gap-1.5">
                        <DoorOpen className="size-3.5" aria-hidden />
                        {visit.roomName}
                      </span>
                    ) : null}
                    <a href={`tel:${visit.patientPhone}`} className="inline-flex items-center gap-1.5 hover:text-gold">
                      <Phone className="size-3.5" aria-hidden />
                      <span dir="ltr">{visit.patientPhone}</span>
                    </a>
                  </div>
                  {visit.notes ? <p className="mt-2 text-sm text-muted">{visit.notes}</p> : null}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {desk && visit.status !== "cancelled" ? (
                      <>
                        {visit.status !== "arrived" ? (
                          <StatusButton
                            id={visit.id}
                            returnTo={returnTo}
                            status="arrived"
                            className={open ? btn("ok", "sm") : btn("ghost", "sm")}
                          >
                            <Check className="size-3.5" aria-hidden />
                            {t("markArrived")}
                          </StatusButton>
                        ) : null}
                        {visit.status !== "no_show" ? (
                          <StatusButton id={visit.id} returnTo={returnTo} status="no_show" className={btn("ghost", "sm")}>
                            <UserX className="size-3.5" aria-hidden />
                            {t("markNoShow")}
                          </StatusButton>
                        ) : null}
                        <Sheet
                          title={t("postpone")}
                          description={visit.patientName}
                          triggerClassName={btn("ghost", "sm")}
                          trigger={
                            <>
                              <CalendarClock className="size-3.5" aria-hidden />
                              {t("postpone")}
                            </>
                          }
                        >
                          <form action={statusAction} data-sheet-close className="grid gap-4">
                            <input type="hidden" name="appointmentId" value={visit.id} />
                            <input type="hidden" name="returnTo" value={returnTo} />
                            <input type="hidden" name="status" value="postponed" />
                            <Field label={t("date")}>
                              <input
                                className={controlClass}
                                type="datetime-local"
                                name="startsAt"
                                required
                                defaultValue={toDatetimeLocalValue(visit.startsAt, zone)}
                              />
                            </Field>
                            <button className={btn("primary")}>
                              <CalendarClock className="size-4" aria-hidden />
                              {t("postpone")}
                            </button>
                          </form>
                        </Sheet>
                        <StatusButton id={visit.id} returnTo={returnTo} status="cancelled" className={btn("danger", "sm")}>
                          <X className="size-3.5" aria-hidden />
                          {t("markCancelled")}
                        </StatusButton>
                      </>
                    ) : null}
                    <Link href={`/patients/${visit.patientId}`} className={`${btn("quiet", "sm")} ms-auto`}>
                      <FileText className="size-3.5" aria-hidden />
                      {t("openFile")}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

function StatusButton({
  id,
  returnTo,
  status,
  className,
  children,
}: {
  id: string;
  returnTo: string;
  status: AppointmentStatus;
  className: string;
  children: ReactNode;
}) {
  return (
    <form action={statusAction}>
      <input type="hidden" name="appointmentId" value={id} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <input type="hidden" name="status" value={status} />
      <button className={className}>{children}</button>
    </form>
  );
}
