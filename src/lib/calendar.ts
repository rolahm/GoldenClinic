export const CALENDAR_VIEWS = ["day", "week", "month"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export function isCalendarView(value: string): value is CalendarView {
  return (CALENDAR_VIEWS as readonly string[]).includes(value);
}

/**
 * Window event that opens the booking sheet. Its `detail` is the day to book
 * (`YYYY-MM-DD`), or empty for the day the calendar is showing.
 */
export const BOOK_EVENT = "gc:book";

/** Window event that opens the visit sheet of a patient file; its `detail` is the appointment to change. */
export const VISIT_EVENT = "gc:visit";

/**
 * Bookable hours, in minutes of the day. Opening hours are not stored per
 * branch yet, so every branch offers the same span.
 */
export const DAY_OPENS = 8 * 60;
export const DAY_CLOSES = 20 * 60;
/** Minutes between two start times that can be booked. */
export const SLOT_STEP = 15;

/** Weekdays with no booking at any branch (0 = Sunday ... 6 = Saturday). The clinics rest on Friday. */
export const CLOSED_WEEKDAYS = [5];

/** True when `date` (YYYY-MM-DD) falls on a closed weekday. */
export function isClosedDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return CLOSED_WEEKDAYS.includes(new Date(Date.UTC(year, month - 1, day)).getUTCDay());
}

/** A stretch of a day (minutes of that day) in which a clinician, and a room if any, is taken. */
export type Busy = { clinicianMembershipId: string; roomId: string | null; from: number; to: number };

/**
 * Start times (`HH:mm`) at which an appointment of `minutes` fits on a day:
 * inside the bookable hours, not before `notBefore`, and with the clinician
 * and the room (when one is picked) both free for the whole appointment.
 */
export function freeSlots(
  busy: Busy[],
  who: { clinicianMembershipId: string; roomId: string },
  minutes: number,
  notBefore: number,
) {
  const taken = busy.filter(
    (span) =>
      span.clinicianMembershipId === who.clinicianMembershipId || (who.roomId !== "" && span.roomId === who.roomId),
  );
  const slots: string[] = [];
  for (let start = DAY_OPENS; start + minutes <= DAY_CLOSES; start += SLOT_STEP) {
    if (start < notBefore) continue;
    if (taken.some((span) => span.from < start + minutes && span.to > start)) continue;
    slots.push(`${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`);
  }
  return slots;
}

/** What the calendar is narrowed to: a department and/or one clinician's membership id. */
export type CalendarFilter = { department?: string; clinician?: string };

/** Calendar URL; leaving `date` empty means "whatever today is". */
export function calendarHref(view: CalendarView, date = "", filter: CalendarFilter = {}) {
  const query = new URLSearchParams({ view });
  if (date) query.set("date", date);
  if (filter.department) query.set("department", filter.department);
  if (filter.clinician) query.set("clinician", filter.clinician);
  return `/calendar?${query}`;
}
