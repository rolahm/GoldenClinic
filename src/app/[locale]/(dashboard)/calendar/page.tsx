import { ChevronLeft, ChevronRight, CircleAlert, Plus, Stethoscope } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import {
  BOOK_EVENT,
  CALENDAR_VIEWS,
  calendarHref,
  isCalendarView,
  type CalendarView,
} from "@/lib/calendar";
import { STAFF_COLORS } from "@/lib/colors";
import { canManageFrontDesk, canSeeClinic } from "@/lib/permissions";
import {
  addDays,
  addMonths,
  dayWindow,
  formatDayRange,
  formatLongDay,
  formatMonth,
  isDay,
  monthWeeks,
  todayInZone,
  weekDates,
} from "@/lib/time";
import { AppointmentForm } from "@/components/appointment-form";
import { PageHeader, Segments } from "@/components/bits";
import { LinkSelect } from "@/components/pickers";
import { Sheet } from "@/components/sheet";
import { btn } from "@/components/styles";
import { listClinicians, listSchedule, packageUsage } from "@/server/appointments";
import { listCatalog } from "@/server/catalog";
import { listBookablePackages } from "@/server/ledger";
import { listPatientOptions } from "@/server/patients";
import { listRooms } from "@/server/rooms";
import { DayView, type Visit } from "./day-view";
import { MonthView } from "./month-view";
import { WeekView } from "./week-view";

export const instant = false;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

const viewLabels = { day: "viewDay", week: "viewWeek", month: "viewMonth" } as const;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  const params = await searchParams;
  const locale = await getLocale();
  // A lab coordinator has no diary; their work starts at the lab orders.
  if (!canSeeClinic(actor)) redirect({ href: "/lab", locale });
  const t = await getTranslations("common");
  const errors = await getTranslations("errors");
  const zone = actor.activeClinic.timezone;
  const today = todayInZone(zone);
  const requested = one(params.date);
  const date = isDay(requested) ? requested : today;
  // Links that stay on today carry no date, so they still mean today tomorrow.
  const kept = date === today ? "" : date;
  const rawView = one(params.view);
  const view: CalendarView = isCalendarView(rawView) ? rawView : "day";
  const department = one(params.department);
  const kind = department === "dental" || department === "aesthetic" ? department : "";
  const error = one(params.error);
  const desk = canManageFrontDesk(actor);

  // Everyone treating at this branch. Clinicians only ever see their own diary.
  const [everyone, everyRoom] = await Promise.all([listClinicians(actor), listRooms(actor)]);
  const clinicians = everyone.filter((item) => item.clinicId === actor.activeClinic.id);
  const rooms = everyRoom.filter((room) => room.clinicId === actor.activeClinic.id);
  const requestedClinician = one(params.clinician);
  const clinician =
    actor.role !== "clinician" && clinicians.some((item) => item.membershipId === requestedClinician)
      ? requestedClinician
      : "";
  const filter = { department: kind, clinician };
  const chosen = clinicians.find((item) => item.membershipId === clinician);

  // The days on screen, and where the arrows lead.
  const weeks = view === "month" ? monthWeeks(date) : [];
  const days = view === "day" ? [date] : view === "week" ? weekDates(date) : weeks.flat();
  const step = (direction: 1 | -1) =>
    view === "month" ? addMonths(date, direction) : addDays(date, view === "week" ? 7 * direction : direction);
  const first = dayWindow(days[0], zone);
  const last = dayWindow(days[days.length - 1], zone);
  const visits = first && last ? await listSchedule(actor, first.start, last.end, kind, clinician) : [];
  const byDay = new Map<string, Visit[]>();
  for (const visit of visits) {
    const day = todayInZone(zone, visit.startsAt);
    byDay.set(day, [...(byDay.get(day) ?? []), visit]);
  }

  // What the arrows step through: today by name, another day by its date, a week by its span, a month by its name.
  const current =
    view === "day" ? date === today : view === "week" ? days.includes(today) : date.slice(0, 7) === today.slice(0, 7);
  const period =
    view === "month"
      ? formatMonth(date, locale)
      : view === "week"
        ? formatDayRange(days[0], days[6], locale)
        : current
          ? t("today")
          : formatLongDay(date, locale);
  const backLabel = t(view === "day" ? "today" : view === "week" ? "thisWeek" : "thisMonth");

  let form = null;
  if (desk) {
    const [patients, catalog, packs] = await Promise.all([
      listPatientOptions(actor),
      listCatalog(actor),
      listBookablePackages(actor),
    ]);
    const usage = await packageUsage(
      actor,
      packs.map((pack) => pack.id),
    );
    form = (
      <Sheet
        title={t("book")}
        openOn={BOOK_EVENT}
        defaultOpen={Boolean(one(params.patient))}
        triggerClassName={btn("primary")}
        trigger={
          <>
            <Plus className="size-4" aria-hidden />
            {t("book")}
          </>
        }
      >
        <AppointmentForm
          patients={patients}
          clinicians={clinicians.map((item) => ({
            membershipId: item.membershipId,
            name: item.name,
            title: item.title,
            treats: item.treats,
          }))}
          rooms={rooms.map((room) => ({ id: room.id, name: room.name, departmentKind: room.departmentKind }))}
          services={catalog.services
            .filter((service) => service.active)
            .map((service) => ({
              id: service.id,
              name: service.name,
              departmentKind: service.departmentKind,
              durationMinutes: service.durationMinutes,
              priceMinor: service.priceMinor,
            }))}
          packs={packs.map((pack) => ({
            id: pack.id,
            patientId: pack.patientId,
            name: pack.name,
            departmentKind: pack.departmentKind,
            total: pack.totalSessions,
            remaining: Math.max(0, pack.totalSessions - (usage.get(pack.id) ?? 0)),
            durationMinutes: pack.durationMinutes,
          }))}
          defaultPatientId={one(params.patient)}
          defaultDay={date}
          returnView={view}
        />
      </Sheet>
    );
  }

  return (
    <>
      <PageHeader
        title={t("calendar")}
        subtitle={view === "day" && current ? <span className="tabular">{formatLongDay(date, locale)}</span> : undefined}
      >
        {current ? null : (
          <Link href={calendarHref(view, "", filter)} className={btn("ghost")}>
            {backLabel}
          </Link>
        )}
        <div className="flex items-center rounded-xl border border-line bg-card shadow-soft">
          <Link
            href={calendarHref(view, step(-1), filter)}
            aria-label={t("previous")}
            title={t("previous")}
            className="grid size-10 place-items-center rounded-s-xl text-muted transition hover:bg-gold-soft hover:text-gold"
          >
            <ChevronLeft className="size-5 rtl:-scale-x-100" aria-hidden />
          </Link>
          <p
            aria-live="polite"
            className="tabular min-w-28 border-x border-line px-4 py-2 text-center text-sm font-semibold whitespace-nowrap"
          >
            {period}
          </p>
          <Link
            href={calendarHref(view, step(1), filter)}
            aria-label={t("next")}
            title={t("next")}
            className="grid size-10 place-items-center rounded-e-xl text-muted transition hover:bg-gold-soft hover:text-gold"
          >
            <ChevronRight className="size-5 rtl:-scale-x-100" aria-hidden />
          </Link>
        </div>
        {form}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <Segments
          label={t("view")}
          items={CALENDAR_VIEWS.map((item) => ({
            href: calendarHref(item, kept, filter),
            label: t(viewLabels[item]),
            active: item === view,
          }))}
        />
        <Segments
          label={t("department")}
          items={(["", "dental", "aesthetic"] as const).map((item) => ({
            href: calendarHref(view, kept, { department: item, clinician }),
            label: item ? t(item) : t("all"),
            active: item === kind,
          }))}
        />
        {actor.role !== "clinician" && clinicians.length > 0 ? (
          <LinkSelect
            label={t("clinician")}
            icon={
              chosen ? (
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: STAFF_COLORS[chosen.color].solid }} />
              ) : (
                <Stethoscope aria-hidden />
              )
            }
            value={calendarHref(view, kept, filter)}
            options={[
              { href: calendarHref(view, kept, { department: kind }), label: t("allStaff") },
              ...clinicians.map((item) => ({
                href: calendarHref(view, kept, { department: kind, clinician: item.membershipId }),
                label: item.title ? `${item.title} ${item.name}` : item.name,
              })),
            ]}
          />
        ) : null}
      </div>

      {/* Who each color stands for; a name narrows the calendar to that person. */}
      {actor.role !== "clinician" && clinicians.length > 1 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t("clinician")}>
          {clinicians.map((item) => {
            const active = item.membershipId === clinician;
            const tone = STAFF_COLORS[item.color];
            return (
              <li key={item.membershipId}>
                <Link
                  href={calendarHref(view, kept, { department: kind, clinician: active ? "" : item.membershipId })}
                  aria-current={active ? "true" : undefined}
                  className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition hover:brightness-95"
                  style={{
                    backgroundColor: active ? tone.soft : undefined,
                    borderColor: active ? tone.solid : "var(--line)",
                    color: tone.solid,
                  }}
                >
                  <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: tone.solid }} />
                  {item.title ? `${item.title} ${item.name}` : item.name}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="flex items-center gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {errors(error as "overlap")}
        </p>
      ) : null}

      {view === "day" ? (
        <DayView visits={visits} zone={zone} desk={desk} rooms={rooms} returnTo={calendarHref("day", date, filter)} />
      ) : null}
      {view === "week" ? (
        <WeekView
          days={days}
          byDay={byDay}
          today={today}
          zone={zone}
          locale={locale}
          filter={filter}
          bookable={desk}
        />
      ) : null}
      {view === "month" ? (
        <MonthView
          weeks={weeks}
          month={date.slice(0, 7)}
          byDay={byDay}
          today={today}
          zone={zone}
          locale={locale}
          filter={filter}
          bookable={desk}
          selected={date}
        />
      ) : null}
    </>
  );
}
