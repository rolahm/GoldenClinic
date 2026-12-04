import { getTranslations } from "next-intl/server";
import { BookDayButton } from "@/components/appointment-form";
import { Link } from "@/i18n/navigation";
import { calendarHref, type CalendarFilter } from "@/lib/calendar";
import { staffColor } from "@/lib/colors";
import { dayParts, formatLongDay, formatTime } from "@/lib/time";
import type { Visit } from "./day-view";

export async function WeekView({
  days,
  byDay,
  today,
  zone,
  locale,
  filter,
  bookable,
}: {
  days: string[];
  byDay: Map<string, Visit[]>;
  today: string;
  zone: string;
  locale: string;
  filter: CalendarFilter;
  /** For the front desk: clicking a day's empty space books into it. */
  bookable: boolean;
}) {
  const t = await getTranslations("common");
  return (
    <div className="grid gap-3 lg:grid-cols-7 lg:gap-2">
      {days.map((day) => {
        const parts = dayParts(day, locale);
        const isToday = day === today;
        const list = byDay.get(day) ?? [];
        return (
          <section
            key={day}
            className={`relative flex gap-3 overflow-hidden rounded-2xl border bg-card p-3 shadow-soft lg:min-h-64 lg:flex-col lg:gap-2 lg:p-2 ${
              isToday ? "border-gold-bright" : "border-line"
            } ${bookable ? "pb-10 lg:pb-10" : ""}`}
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
              href={calendarHref("day", day, filter)}
              className="group relative flex w-14 shrink-0 flex-col items-center gap-1 lg:w-auto lg:flex-row lg:justify-between lg:px-1 lg:py-1"
            >
              <span className={`text-xs font-semibold ${isToday ? "text-gold" : "text-muted"}`}>{parts.weekday}</span>
              <span
                className={`tabular grid size-9 place-items-center rounded-full text-sm font-semibold transition ${
                  isToday
                    ? "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink"
                    : "bg-sunken text-foreground group-hover:bg-gold-soft group-hover:text-gold"
                }`}
              >
                {parts.day}
              </span>
            </Link>
            <div className="pointer-events-none relative grid min-w-0 flex-1 content-start gap-1.5 *:pointer-events-auto">
              {list.length === 0 && !bookable ? <p className="py-2 text-center text-sm text-faint lg:py-6">—</p> : null}
              {list.map((visit) => {
                const closed = visit.status === "cancelled" || visit.status === "no_show";
                const tone = staffColor(visit.clinicianColor, visit.clinicianMembershipId);
                return (
                  <Link
                    key={visit.id}
                    href={`/patients/${visit.patientId}`}
                    title={[visit.patientName, visit.clinicianName, visit.roomName, t(visit.status)].filter(Boolean).join(" · ")}
                    className={`rounded-xl border-s-[3px] px-2.5 py-1.5 text-xs transition hover:brightness-95 ${
                      closed ? "opacity-55" : ""
                    }`}
                    style={{ backgroundColor: tone.soft, borderColor: tone.solid }}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="tabular font-semibold" style={{ color: tone.solid }}>
                        {formatTime(visit.startsAt, zone)}
                      </span>
                      {visit.status === "arrived" ? <span className="size-1.5 rounded-full bg-ok" aria-hidden /> : null}
                    </span>
                    <span className={`mt-0.5 block truncate font-medium ${closed ? "line-through" : ""}`}>
                      {visit.patientName}
                    </span>
                    <span className="block truncate font-medium" style={{ color: tone.solid }}>
                      {visit.clinicianName}
                    </span>
                    <span className="block truncate text-muted">
                      {[visit.roomName, t(visit.status)].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
