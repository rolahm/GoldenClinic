import { getTranslations } from "next-intl/server";
import { BookDayButton } from "@/components/appointment-form";
import { Link } from "@/i18n/navigation";
import { calendarHref, type CalendarFilter } from "@/lib/calendar";
import { staffColor } from "@/lib/colors";
import { dayParts, formatLongDay, formatTime } from "@/lib/time";
import type { Visit } from "./day-view";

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
}) {
  const t = await getTranslations("common");
  const days = weeks.flat();

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
      <div className="grid grid-cols-7 border-b border-line bg-sunken/60">
        {weeks[0].map((day) => (
          <p key={day} className="truncate px-0.5 py-2 text-center text-[11px] font-semibold text-muted sm:text-xs">
            {dayParts(day, locale).weekday}
          </p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, index) => {
          const list = byDay.get(day) ?? [];
          // The phone summary counts what is still on; cancelled visits only show in the lists.
          const live = list.filter((visit) => visit.status !== "cancelled");
          const inMonth = day.startsWith(month);
          const isToday = day === today;
          const dayHref = calendarHref("day", day, filter);
          return (
            <div
              key={day}
              className={`relative flex min-h-16 min-w-0 flex-col gap-1 border-line p-1 sm:min-h-28 sm:p-1.5 ${
                index % 7 === 6 ? "" : "border-e"
              } ${index < days.length - 7 ? "border-b" : ""} ${inMonth ? "" : "bg-sunken/50"}`}
            >
              {/* On phones the whole cell opens the day, and booking happens from there. */}
              {/* On larger screens it sits under the day's content: any empty space books into this day. */}
              {bookable ? (
                <BookDayButton
                  day={day}
                  label={t("bookOnDay", { date: formatLongDay(day, locale) })}
                  className="absolute inset-0 hidden cursor-pointer transition hover:bg-gold-soft/40 sm:block"
                />
              ) : null}
              <Link
                href={dayHref}
                aria-label={formatLongDay(day, locale)}
                className="group w-fit rounded-full max-sm:after:absolute max-sm:after:inset-0 sm:relative"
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

              {live.length > 0 ? (
                <p className="flex items-center gap-1 px-0.5 sm:hidden">
                  {/* One dot per person treating that day. */}
                  {[...new Set(live.map((visit) => staffColor(visit.clinicianColor, visit.clinicianMembershipId).solid))]
                    .slice(0, 3)
                    .map((solid) => (
                      <span key={solid} className="size-1.5 rounded-full" style={{ backgroundColor: solid }} aria-hidden />
                    ))}
                  <span className="tabular text-[11px] font-semibold text-muted">{live.length}</span>
                </p>
              ) : null}

              <div className="pointer-events-none relative hidden min-w-0 gap-1 *:pointer-events-auto sm:grid">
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
  );
}
