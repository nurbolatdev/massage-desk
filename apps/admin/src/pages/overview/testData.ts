import { addDays } from "@massage-desk/shared";
import { cloneElement, type ReactElement } from "react";

import type { BusyHours, DailyBookings, Funnel, ServiceRevenueItem } from "@/lib/data/reports";
import type { ActivityStats, OverviewStats } from "@/lib/data/stats";

/** Every date from `from` to `to` inclusive, as `YYYY-MM-DD`. */
export function dateRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

/** The week 2026-10-26..2026-11-01 from the dashboard mockup. */
export const WEEK_DAYS: DailyBookings[] = [
  { day: "2026-10-26", bot: 7, manual: 1 },
  { day: "2026-10-27", bot: 6, manual: 1 },
  { day: "2026-10-28", bot: 6, manual: 1 },
  { day: "2026-10-29", bot: 5, manual: 2 },
  { day: "2026-10-30", bot: 2, manual: 0 },
  { day: "2026-10-31", bot: 4, manual: 1 },
  { day: "2026-11-01", bot: 0, manual: 0 },
];

/** November 2026: one bot booking a day, and two manual ones on the 3rd. */
export const MONTH_DAYS: DailyBookings[] = dateRange("2026-11-01", "2026-11-30").map((day) => ({
  day,
  bot: 1,
  manual: day === "2026-11-03" ? 2 : 0,
}));

/** The three services from the dashboard mockup. */
export const MOCKUP_SERVICES: ServiceRevenueItem[] = [
  { serviceId: "svc-1", name: "Общий массаж", durationMin: 90, appointments: 14, revenue: 168000 },
  { serviceId: "svc-2", name: "Массаж спины", durationMin: 60, appointments: 15, revenue: 120000 },
  {
    serviceId: "svc-3",
    name: "Шейно-воротниковая",
    durationMin: 30,
    appointments: 7,
    revenue: 35000,
  },
];

/** Recharts module with `ResponsiveContainer` replaced by a fixed 560×200 size, because jsdom has no layout. */
export function withFixedChartSize<T extends object>(actual: T): T {
  return {
    ...actual,
    ResponsiveContainer: ({
      children,
    }: {
      children: ReactElement<{ width?: number; height?: number }>;
    }) => cloneElement(children, { width: 560, height: 200 }),
  };
}

/** Busy hours from the dashboard mockup (weekdays Monday to Sunday, hours 9..18); other hours are empty. */
const MOCKUP_HEAT = [
  [1, 3, 3, 2, 0, 1, 2, 2, 3, 2],
  [2, 3, 2, 1, 0, 1, 1, 2, 3, 3],
  [1, 2, 3, 2, 0, 2, 2, 1, 2, 2],
  [1, 2, 2, 1, 0, 1, 1, 1, 3, 2],
  [0, 1, 1, 0, 0, 0, 0, 1, 1, 1],
  [2, 3, 3, 2, 1, 1, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
];

export const MOCKUP_BUSY_HOURS: BusyHours[] = MOCKUP_HEAT.map((counts, index) => ({
  weekday: index + 1,
  appointments: Array.from({ length: 24 }, (_, hour) => counts[hour - 9] ?? 0),
}));

export const MOCKUP_FUNNEL: Funnel = {
  wrote: 58,
  offeredTime: null,
  booked: 36,
  came: 34,
  conversionPercent: 62,
  handedToMaster: 5,
};

/** The week 2026-10-26..2026-11-01 of the dashboard mockup. */
export const MOCKUP_OVERVIEW: OverviewStats = {
  period: "week",
  from: "2026-10-26",
  to: "2026-11-01",
  previousFrom: "2026-10-19",
  previousTo: "2026-10-25",
  timeZone: "Asia/Tashkent",
  current: {
    appointments: 36,
    botAppointments: 30,
    manualAppointments: 6,
    botPercent: 83,
    noShows: 2,
    noShowPercent: 6,
    visits: 34,
    revenue: 323000,
  },
  previous: {
    appointments: 31,
    botAppointments: 25,
    manualAppointments: 6,
    botPercent: 81,
    noShows: 1,
    noShowPercent: 3,
    visits: 30,
    revenue: 288400,
  },
  days: WEEK_DAYS,
  services: MOCKUP_SERVICES,
  repeatClients: {
    clients: 34,
    repeatClients: 25,
    percent: 74,
  },
};

/** Response time, busy hours and funnel of the same dashboard mockup week. */
export const MOCKUP_ACTIVITY: ActivityStats = {
  period: "week",
  from: "2026-10-26",
  to: "2026-11-01",
  previousFrom: "2026-10-19",
  previousTo: "2026-10-25",
  timeZone: "Asia/Tashkent",
  firstResponse: {
    medianSeconds: 14,
    previousMedianSeconds: 20,
  },
  busyHours: MOCKUP_BUSY_HOURS,
  funnel: MOCKUP_FUNNEL,
};
