import { dayDate } from "@massage-desk/shared";

const formats = new Map<string, Intl.DateTimeFormat>();

function cached(key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let f = formats.get(key);
  if (f === undefined) {
    f = new Intl.DateTimeFormat("ru-RU", options);
    formats.set(key, f);
  }
  return f;
}

export const NBSP = "\u00a0";

/** "9:00" (no leading zero) in the master's time zone. */
export function formatTime(date: Date, timeZone: string): string {
  return cached(`time|${timeZone}`, {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
}

/** "8 ноября" for a calendar day (YYYY-MM-DD). */
export function formatDayMonth(day: string): string {
  return cached("daymonth", { day: "numeric", month: "long", timeZone: "UTC" }).format(dayDate(day));
}

/** "2 нояб." in the master's time zone. */
export function formatDayMonthShort(date: Date, timeZone: string): string {
  return cached(`daymonthshort|${timeZone}`, { day: "numeric", month: "short", timeZone }).format(date);
}

/** "12 окт." for a calendar day (YYYY-MM-DD). */
export function formatDayMonthAbbr(day: string): string {
  return cached("daymonthabbr", { day: "numeric", month: "short", timeZone: "UTC" }).format(dayDate(day));
}

/** "пн, 2 нояб." for a calendar day (YYYY-MM-DD). */
export function formatWeekdayDayMonth(day: string): string {
  return cached("weekdaydaymonth", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dayDate(day));
}

/** "12 окт. 2025 г." for a calendar day (YYYY-MM-DD). */
export function formatDayMonthYear(day: string): string {
  return cached("daymonthyear", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    dayDate(day),
  );
}

/** Russian plural form for `n`: 1 запись, 2 записи, 5 записей. */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/** "14 сек", "2 мин", "3 ч" for a duration in seconds. */
export function formatResponseTime(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s}${NBSP}сек`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}${NBSP}мин`;
  const h = Math.round(s / 3600);
  return `${h}${NBSP}ч`;
}

/**
 * Inclusive date range for YYYY-MM-DD bounds:
 * "2 – 8 ноября 2026", "26 октября – 1 ноября 2026", "29 декабря 2025 – 4 января 2026".
 */
export function formatPeriodRange(from: string, to: string): string {
  const fromYear = from.slice(0, 4);
  const toYear = to.slice(0, 4);
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${Number(from.slice(8))} – ${formatDayMonth(to)} ${toYear}`;
  }
  if (fromYear === toYear) {
    return `${formatDayMonth(from)} – ${formatDayMonth(to)} ${toYear}`;
  }
  return `${formatDayMonth(from)} ${fromYear} – ${formatDayMonth(to)} ${toYear}`;
}

/** "01.11.2026" for a calendar day (YYYY-MM-DD), for files and spreadsheets. */
export function formatDateNumeric(day: string): string {
  return `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
}
