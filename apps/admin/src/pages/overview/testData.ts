import { addDays } from "@massage-desk/shared";
import { cloneElement, type ReactElement } from "react";

import type { DailyBookings, ServiceRevenueItem } from "@/lib/data/reports";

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
