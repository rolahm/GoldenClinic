export function tzOffsetMs(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = bag.hour === "24" ? 0 : Number(bag.hour);
  const asUtc = Date.UTC(
    Number(bag.year),
    Number(bag.month) - 1,
    Number(bag.day),
    hour,
    Number(bag.minute),
    Number(bag.second),
  );
  return asUtc - date.getTime();
}

export function zonedLocalToUtc(local: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const guess = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)),
  );
  return new Date(guess.getTime() - tzOffsetMs(guess, timeZone));
}

export function toDatetimeLocalValue(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = bag.hour === "24" ? "00" : bag.hour;
  return `${bag.year}-${bag.month}-${bag.day}T${hour}:${bag.minute}`;
}

export function todayInZone(timeZone: string, now = new Date()) {
  return toDatetimeLocalValue(now, timeZone).slice(0, 10);
}

export function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

export function weekDates(anchor: string) {
  const [year, month, day] = anchor.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const start = new Date(utc);
  start.setUTCDate(start.getUTCDate() - utc.getUTCDay());
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

/** True for a real calendar day written as `YYYY-MM-DD`. */
export function isDay(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

/** Same day in another month; the 31st lands on the last day of a shorter month. */
export function addMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)));
  return next.toISOString().slice(0, 10);
}

/** Whole weeks covering the month of `anchor`, Sunday first. */
export function monthWeeks(anchor: string) {
  const month = anchor.slice(0, 7);
  const weeks = [weekDates(`${month}-01`)];
  for (;;) {
    const next = addDays(weeks[weeks.length - 1][6], 1);
    if (!next.startsWith(month)) return weeks;
    weeks.push(weekDates(next));
  }
}

export function formatMonth(date: string, locale: string) {
  const [year, month] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

/** A span of days in one phrase, such as "6–12 December 2026". */
export function formatDayRange(from: string, to: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).formatRange(
    utcDay(from),
    utcDay(to),
  );
}

export function formatWhen(date: Date, timeZone: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDay(date: string, locale: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function utcDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatLongDay(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDay(date));
}

export function dayParts(date: string, locale: string) {
  const value = utcDay(date);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(value);
  return {
    weekday: part({ weekday: "short" }),
    day: String(value.getUTCDate()),
    month: part({ month: "short" }),
  };
}

/** 24-hour clock time in the clinic's zone, e.g. `09:30`. */
export function formatTime(date: Date, timeZone: string) {
  return toDatetimeLocalValue(date, timeZone).slice(11);
}

export function formatDate(date: Date, timeZone: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: "medium" }).format(date);
}

export function dayWindow(date: string, timeZone: string) {
  const start = zonedLocalToUtc(`${date}T00:00`, timeZone);
  const end = zonedLocalToUtc(`${addDays(date, 1)}T00:00`, timeZone);
  if (!start || !end) return null;
  return { start, end };
}
