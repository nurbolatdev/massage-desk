import { isoWeekday } from "@massage-desk/shared";

import { NBSP, formatDayMonthAbbr, formatWeekdayDayMonth, plural } from "@/lib/format";

import { WEEKDAYS_LONG, WEEKDAYS_SHORT } from "./calendar";
import { formatPrice } from "./services";
import { NO_DATA, type ActivityStats, type OverviewStats, type StatsPeriod } from "./stats";

export type DailyBookings = OverviewStats["days"][number];
export type ServiceRevenueItem = OverviewStats["services"][number];
export type RepeatClients = OverviewStats["repeatClients"];

export const DAILY_TITLE = "Записи по дням";
export const WEEKLY_TITLE = "Записи по неделям";
export const BOT_SERIES = "Бот";
export const MANUAL_SERIES = "Вручную";
export const TOTAL_COLUMN = "Всего";
export const DAY_COLUMN = "День";
export const WEEK_COLUMN = "Неделя";
export const SERVICES_TITLE = "Доход по услугам";
export const REPEAT_TITLE = "Повторные клиенты";

/** One bar of the bookings chart; `label` is shown on the axis, `title` in the text table. */
export type DayBar = {
  key: string;
  label: string;
  title: string;
  bot: number;
  manual: number;
  total: number;
};

export type ServiceRow = {
  id: string;
  name: string;
  count: string;
  sum: string;
  share: number;
};

export function bookingsTitle(period: StatsPeriod): string {
  return period === "week" ? DAILY_TITLE : WEEKLY_TITLE;
}

export function bookingsColumn(period: StatsPeriod): string {
  return period === "week" ? DAY_COLUMN : WEEK_COLUMN;
}

function weekPartTitle(first: string, last: string): string {
  if (first === last) return formatDayMonthAbbr(first);
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${Number(first.slice(8))} – ${formatDayMonthAbbr(last)}`;
  }
  return `${formatDayMonthAbbr(first)} – ${formatDayMonthAbbr(last)}`;
}

/** Bookings per day (week) or per calendar-week part (month, quarter); `days` come from the API in order, with every day present. */
export function dayBars(period: StatsPeriod, days: readonly DailyBookings[]): DayBar[] {
  if (period === "week") {
    return days.map(({ day, bot, manual }) => ({
      key: day,
      label: WEEKDAYS_SHORT[isoWeekday(day) - 1] ?? "",
      title: formatWeekdayDayMonth(day),
      bot,
      manual,
      total: bot + manual,
    }));
  }

  const groups: Array<{ first: string; last: string; bot: number; manual: number }> = [];
  for (const item of days) {
    const current = groups[groups.length - 1];
    if (current === undefined || isoWeekday(item.day) === 1) {
      groups.push({ first: item.day, last: item.day, bot: item.bot, manual: item.manual });
    } else {
      current.last = item.day;
      current.bot += item.bot;
      current.manual += item.manual;
    }
  }

  return groups.map(({ first, last, bot, manual }) => ({
    key: first,
    label: formatDayMonthAbbr(first),
    title: weekPartTitle(first, last),
    bot,
    manual,
    total: bot + manual,
  }));
}

export function serviceRows(services: readonly ServiceRevenueItem[]): ServiceRow[] {
  const max = services.reduce((best, item) => Math.max(best, item.revenue), 0);
  return services.map((service) => ({
    id: service.serviceId,
    name: `${service.name} · ${service.durationMin}${NBSP}мин`,
    count: `${service.appointments} ${plural(service.appointments, "запись", "записи", "записей")}`,
    sum: formatPrice(Math.round(service.revenue)),
    share: max > 0 ? Math.round((service.revenue * 100) / max) : 0,
  }));
}

export function repeatValue(repeat: RepeatClients): string {
  return repeat.percent === null ? NO_DATA : `${repeat.percent}%`;
}

export type BusyHours = ActivityStats["busyHours"][number];
export type Funnel = ActivityStats["funnel"];

export const HEATMAP_TITLE = "Загруженность по часам";
export const HEAT_LEGEND = "Записей в час:";
export const HEAT_LEVEL_LABELS = ["0", "1", "2", "3+"] as const;
export const HEAT_FIRST_HOUR = 9;
export const HEAT_LAST_HOUR = 18;
export const FUNNEL_TITLE = "От сообщения до записи";

const HOURS_IN_DAY = 24;
const PEAK_RANGES_LIMIT = 3;

export type HeatLevel = 0 | 1 | 2 | 3;
export type HeatCell = { hour: number; count: number; level: HeatLevel };
export type HeatRow = { weekday: number; label: string; title: string; cells: HeatCell[] };
export type Heatmap = { hours: number[]; rows: HeatRow[]; peak: string };

export function heatLevel(count: number): HeatLevel {
  if (count >= 3) return 3;
  if (count === 2) return 2;
  if (count === 1) return 1;
  return 0;
}

export function hourText(hour: number): string {
  return `${hour}:00`;
}

function countAt(busyHours: readonly BusyHours[], weekday: number, hour: number): number {
  const row = busyHours.find((item) => item.weekday === weekday);
  return row?.appointments[hour] ?? 0;
}

function hourTotals(busyHours: readonly BusyHours[]): number[] {
  const totals: number[] = [];
  for (let hour = 0; hour < HOURS_IN_DAY; hour++) {
    let sum = 0;
    for (let weekday = 1; weekday <= WEEKDAYS_SHORT.length; weekday++) {
      sum += countAt(busyHours, weekday, hour);
    }
    totals.push(sum);
  }
  return totals;
}

function joinRanges(ranges: readonly string[]): string {
  if (ranges.length <= 1) return ranges.join("");
  return `${ranges.slice(0, -1).join(", ")} и ${ranges[ranges.length - 1]}`;
}

/** Text hint with the busiest hours: those with at least 80 % of the peak total, merged into at most 3 ranges. */
export function peakHint(busyHours: readonly BusyHours[]): string {
  const totals = hourTotals(busyHours);
  const max = Math.max(...totals);
  if (max === 0) return `Пик — ${NO_DATA}.`;

  const ranges: Array<{ first: number; last: number; sum: number }> = [];
  totals.forEach((total, hour) => {
    if (total <= 0 || total * 5 < max * 4) return;
    const current = ranges[ranges.length - 1];
    if (current !== undefined && current.last === hour - 1) {
      current.last = hour;
      current.sum += total;
    } else {
      ranges.push({ first: hour, last: hour, sum: total });
    }
  });

  const kept = [...ranges]
    .sort((a, b) => b.sum - a.sum || a.first - b.first)
    .slice(0, PEAK_RANGES_LIMIT)
    .sort((a, b) => a.first - b.first)
    .map(({ first, last }) => `${hourText(first)}–${hourText(last + 1)}`);
  return `Пик — ${joinRanges(kept)}.`;
}

/** Bookings per weekday and hour. Rows are matched by weekday; hours widen beyond 9–18 so no booking is hidden. */
export function heatmap(busyHours: readonly BusyHours[]): Heatmap {
  const totals = hourTotals(busyHours);
  const busy = totals.flatMap((total, hour) => (total > 0 ? [hour] : []));
  const first = Math.min(HEAT_FIRST_HOUR, ...busy);
  const last = Math.max(HEAT_LAST_HOUR, ...busy);
  const hours: number[] = [];
  for (let hour = first; hour <= last; hour++) hours.push(hour);

  const rows = WEEKDAYS_SHORT.map((label, index): HeatRow => {
    const weekday = index + 1;
    return {
      weekday,
      label,
      title: WEEKDAYS_LONG[index] ?? "",
      cells: hours.map((hour) => {
        const count = countAt(busyHours, weekday, hour);
        return { hour, count, level: heatLevel(count) };
      }),
    };
  });

  return { hours, rows, peak: peakHint(busyHours) };
}

/** A theme colour name for a share bar. */
export type BarTone = "stone-light" | "brand-mid" | "primary-mid" | "primary";

export type FunnelRow = {
  key: "wrote" | "offeredTime" | "booked" | "came";
  label: string;
  value: string;
  share: number;
  tone: BarTone;
};

export function funnelRows(funnel: Funnel): FunnelRow[] {
  const steps: Array<{ key: FunnelRow["key"]; label: string; count: number | null; tone: BarTone }> = [
    { key: "wrote", label: "Написали", count: funnel.wrote, tone: "stone-light" },
    { key: "offeredTime", label: "Бот предложил время", count: funnel.offeredTime, tone: "brand-mid" },
    { key: "booked", label: "Записались", count: funnel.booked, tone: "primary-mid" },
    { key: "came", label: "Пришли", count: funnel.came, tone: "primary" },
  ];
  return steps.map(({ key, label, count, tone }) => ({
    key,
    label,
    value: count === null ? NO_DATA : String(count),
    share: count === null || funnel.wrote <= 0 ? 0 : Math.round((count * 100) / funnel.wrote),
    tone,
  }));
}

export function conversionText(percent: number | null): string {
  return percent === null ? `Конверсия: ${NO_DATA}` : `Конверсия ${percent}%`;
}

export function handedText(count: number): string {
  return `Передано мастеру: ${count}`;
}
