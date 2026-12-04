import { getTranslations } from "next-intl/server";
import { BookDayButton } from "@/components/appointment-form";
import { Link } from "@/i18n/navigation";
import { calendarHref, type CalendarFilter } from "@/lib/calendar";
import { staffColor } from "@/lib/colors";
import { dayParts, formatLongDay, formatTime } from "@/lib/time";
import type { Visit } from "./day-view";
import { MonthPhone, type PhoneVisit } from "./month-phone";

/** Appointments listed by name in a day cell before the rest collapse into "+N". */
const VISIBLE = 3;

export async function MonthView({
  weeks,
  month,
  byDay,
  today,
  zone,
  locale,
  filter,
  bookable,
  selected,
}: {
  weeks: string[][];
  /** `YYYY-MM` of the month being shown; other days are greyed out. */
  month: string;
  byDay: Map<string, Visit[]>;
  today: string;
  zone: string;
  locale: string;
  filter: CalendarFilter;
  /** For the front desk: clicking a day's empty space books into it. */
  bookable: boolean;
  /** The day whose appointments a phone lists under the month to begin with. */
  selected: string;
}) {
  const t = await getTranslations("common");
  const days = weeks.flat();
  const forPhone: Record<string, PhoneVisit[]> = {};
  for (const [day, list] of byDay) {
    forPhone[day] = list.map((visit) => {
      const tone = staffColor(visit.clinicianColor, visit.clinicianMembershipId);
      return {
        id: visit.id,
        patientId: visit.patientId,
        patientName: visit.patientName,
        time: formatTime(visit.startsAt, zone),
        clinicianName: visit.clinicianName,
        detail: [visit.serviceName, visit.roomName].filter(Boolean).join(" · "),
        status: visit.status,
        solid: tone.solid,
        soft: tone.soft,
      };
    });
  }

  return (
    <>
    {/* A phone gets its own month: day cells to tap, and the tapped day's appointments listed below. */}
    <MonthPhone
      key={selected}
      weeks={weeks}
      month={month}
      today={today}
      initialDay={selected}
      visits={forPhone}
      weekdays={weeks[0].map((day) => dayParts(day, locale).weekday)}
      dayNames={Object.fromEntries(days.map((day) => [day, formatLongDay(day, locale)]))}
      filter={filter}
      bookable={bookable}
    />
    <div className="hidden overflow-hidden rounded-3xl border border-line bg-card shadow-soft sm:block">
      <div className="grid grid-cols-7 border-b border-line bg-sunken/60">
        {weeks[0].map((day) => (
          <p key={day} className="truncate px-0.5 py-2 text-center text-xs font-semibold text-muted">
            {dayParts(day, locale).weekday}
          </p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, index) => {
          const list = byDay.get(day) ?? [];
          const inMonth = day.startsWith(month);
          const isToday = day === today;
          const dayHref = calendarHref("day", day, filter);
          return (
            <div
              key={day}
              className={`relative flex min-h-28 min-w-0 flex-col gap-1 border-line p-1.5 ${
                index % 7 === 6 ? "" : "border-e"
              } ${index < days.length - 7 ? "border-b" : ""} ${inMonth ? "" : "bg-sunken/50"}`}
            >
              {/* Sits under the day's content: any empty space books into this day. */}
              {bookable ? (
                <BookDayButton
                  day={day}
                  label={t("bookOnDay", { date: formatLongDay(day, locale) })}
                  className="absolute inset-0 cursor-pointer transition hover:bg-gold-soft/40"
                />
              ) : null}
              <Link
                href={dayHref}
                aria-label={formatLongDay(day, locale)}
                className="group relative w-fit rounded-full"
              >
                <span
                  className={`tabular grid size-7 place-items-center rounded-full text-xs font-semibold transition ${
                    isToday
                      ? "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink"
                      : `group-hover:bg-gold-soft group-hover:text-gold ${inMonth ? "text-foreground" : "text-faint"}`
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
              </Link>

              <div className="pointer-events-none relative grid min-w-0 gap-1 *:pointer-events-auto">
                {list.slice(0, VISIBLE).map((visit) => {
                  const closed = visit.status === "cancelled" || visit.status === "no_show";
                  const tone = staffColor(visit.clinicianColor, visit.clinicianMembershipId);
                  return (
                    <Link
                      key={visit.id}
                      href={`/patients/${visit.patientId}`}
                      title={[formatTime(visit.startsAt, zone), visit.patientName, visit.clinicianName, visit.roomName, t(visit.status)]
                        .filter(Boolean)
                        .join(" · ")}
                      className={`flex min-w-0 items-center gap-1.5 rounded-md border-s-2 px-1.5 py-0.5 text-[11px] transition hover:brightness-95 ${
                        closed ? "opacity-55" : ""
                      }`}
                      style={{ backgroundColor: tone.soft, borderColor: tone.solid }}
                    >
                      <span className="tabular shrink-0 font-semibold" style={{ color: tone.solid }}>
                        {formatTime(visit.startsAt, zone)}
                      </span>
                      <span className={`truncate font-medium ${closed ? "line-through" : ""}`}>{visit.patientName}</span>
                    </Link>
                  );
                })}
                {list.length > VISIBLE ? (
                  <Link href={dayHref} className="tabular px-1.5 text-[11px] font-semibold text-muted hover:text-gold">
                    +{list.length - VISIBLE}
                  </Link>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
