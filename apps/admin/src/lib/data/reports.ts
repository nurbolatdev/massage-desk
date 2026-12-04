import { isoWeekday } from "@massage-desk/shared";

import { NBSP, formatDayMonthAbbr, formatWeekdayDayMonth, plural } from "@/lib/format";

import { WEEKDAYS_SHORT } from "./calendar";
import { formatPrice } from "./services";
import { NO_DATA, type OverviewStats, type StatsPeriod } from "./stats";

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
