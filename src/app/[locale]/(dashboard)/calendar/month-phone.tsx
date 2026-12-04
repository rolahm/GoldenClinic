"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { BookDayButton } from "@/components/appointment-form";
import { btn } from "@/components/styles";
import { Link } from "@/i18n/navigation";
import { calendarHref, type CalendarFilter } from "@/lib/calendar";

/** One appointment as the phone list shows it; times and colors are worked out on the server. */
export type PhoneVisit = {
  id: string;
  patientId: string;
  patientName: string;
  time: string;
  clinicianName: string;
  /** Treatment and room, already joined. */
  detail: string;
  status: string;
  solid: string;
  soft: string;
};

/**
 * The month on a phone: a cell is too small for names, so it shows who works
 * that day and how many visits there are, and tapping it lists that day's
 * appointments under the month.
 */
export function MonthPhone({
  weeks,
  month,
  today,
  initialDay,
  visits,
  weekdays,
  dayNames,
  filter,
  bookable,
}: {
  weeks: string[][];
  month: string;
  today: string;
  initialDay: string;
  visits: Record<string, PhoneVisit[]>;
  /** Short weekday names, one per column. */
  weekdays: string[];
  /**
   * Every day on screen written out in full. They come from the server so that
   * dates read the same here as on the rest of the site, whatever the phone.
   */
  dayNames: Record<string, string>;
  filter: CalendarFilter;
  bookable: boolean;
}) {
  const t = useTranslations("common");
  const [selected, setSelected] = useState(initialDay);
  const days = weeks.flat();
  const list = visits[selected] ?? [];

  return (
    <div className="grid gap-3 sm:hidden">
      <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
        <div className="grid grid-cols-7 border-b border-line bg-sunken/60">
          {weekdays.map((name) => (
            <p key={name} className="truncate px-0.5 py-2 text-center text-[11px] font-semibold text-muted">
              {name}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day, index) => {
            // Cancelled visits are not counted here; they still show in the list.
            const live = (visits[day] ?? []).filter((visit) => visit.status !== "cancelled");
            const inMonth = day.startsWith(month);
            const isToday = day === today;
            const isSelected = day === selected;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={isSelected}
                aria-label={dayNames[day]}
                onClick={() => setSelected(day)}
                className={`flex min-h-14 min-w-0 flex-col items-center gap-1 border-line p-1 transition ${
                  index % 7 === 6 ? "" : "border-e"
                } ${index < days.length - 7 ? "border-b" : ""} ${
                  isSelected ? "bg-gold-soft" : inMonth ? "" : "bg-sunken/50"
                }`}
              >
                <span
                  className={`tabular grid size-7 place-items-center rounded-full text-xs font-semibold ${
                    isToday
                      ? "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink"
                      : isSelected
                        ? "bg-card text-gold ring-1 ring-gold-bright"
                        : inMonth
                          ? "text-foreground"
                          : "text-faint"
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
                {live.length > 0 ? (
                  <span className="flex items-center gap-0.5">
                    {/* One dot per person treating that day. */}
                    {[...new Set(live.map((visit) => visit.solid))].slice(0, 3).map((solid) => (
                      <span key={solid} className="size-1.5 rounded-full" style={{ backgroundColor: solid }} aria-hidden />
                    ))}
                    <span className="tabular ms-0.5 text-[11px] font-semibold text-muted">{live.length}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <section aria-live="polite" className="rounded-3xl border border-line bg-card p-3 shadow-soft">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold">{dayNames[selected]}</h2>
          <div className="flex shrink-0 items-center gap-2">
            <Link href={calendarHref("day", selected, filter)} className={btn("ghost", "sm")}>
              {t("openDay")}
            </Link>
            {bookable ? (
              <BookDayButton
                day={selected}
                label={t("bookOnDay", { date: dayNames[selected] })}
                className={`${btn("soft", "sm")} px-2`}
              >
                <Plus className="size-4" aria-hidden />
              </BookDayButton>
            ) : null}
          </div>
        </div>
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-faint">{t("noAppointments")}</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {list.map((visit) => {
              const closed = visit.status === "cancelled" || visit.status === "no_show";
              return (
                <li key={visit.id}>
                  <Link
                    href={`/patients/${visit.patientId}`}
                    className={`flex items-start gap-3 rounded-xl border-s-[3px] px-3 py-2 text-sm transition active:brightness-95 ${
                      closed ? "opacity-55" : ""
                    }`}
                    style={{ backgroundColor: visit.soft, borderColor: visit.solid }}
                  >
                    <span className="tabular shrink-0 pt-0.5 font-semibold" style={{ color: visit.solid }}>
                      {visit.time}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-semibold ${closed ? "line-through" : ""}`}>
                        {visit.patientName}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        <span className="font-medium" style={{ color: visit.solid }}>
                          {visit.clinicianName}
                        </span>
                        {visit.detail ? ` · ${visit.detail}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 pt-0.5 text-xs font-medium text-muted">{t(visit.status as "confirmed")}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
