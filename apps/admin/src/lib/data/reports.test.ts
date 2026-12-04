import { addDays } from "@massage-desk/shared";
import { describe, expect, it } from "vitest";

import { NBSP } from "@/lib/format";

import {
  bookingsColumn,
  bookingsTitle,
  dayBars,
  repeatValue,
  serviceRows,
  type DailyBookings,
  type RepeatClients,
  type ServiceRevenueItem,
} from "./reports";
import type { StatsPeriod } from "./stats";

function dateRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

const WEEK_DAYS: DailyBookings[] = [
  { day: "2026-10-26", bot: 7, manual: 1 },
  { day: "2026-10-27", bot: 6, manual: 1 },
  { day: "2026-10-28", bot: 6, manual: 1 },
  { day: "2026-10-29", bot: 5, manual: 2 },
  { day: "2026-10-30", bot: 2, manual: 0 },
  { day: "2026-10-31", bot: 4, manual: 1 },
  { day: "2026-11-01", bot: 0, manual: 0 },
];

const MOCKUP_SERVICES: ServiceRevenueItem[] = [
  { serviceId: "svc-1", name: "Общий массаж", durationMin: 90, appointments: 14, revenue: 168000 },
  { serviceId: "svc-2", name: "Массаж спины", durationMin: 60, appointments: 15, revenue: 120000 },
  { serviceId: "svc-3", name: "Шейно-воротниковая", durationMin: 30, appointments: 7, revenue: 35000 },
];

describe("bookingsTitle and bookingsColumn", () => {
  it.each<[StatsPeriod, string, string]>([
    ["week", "Записи по дням", "День"],
    ["month", "Записи по неделям", "Неделя"],
    ["quarter", "Записи по неделям", "Неделя"],
  ])("returns title and column for %s", (period, title, column) => {
    expect(bookingsTitle(period)).toBe(title);
    expect(bookingsColumn(period)).toBe(column);
  });
});

describe("dayBars", () => {
  it("builds 7 daily bars for the mockup week", () => {
    const bars = dayBars("week", WEEK_DAYS);

    expect(bars).toHaveLength(7);
    expect(bars.map((b) => b.label)).toEqual(["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]);
    expect(bars.map((b) => b.total)).toEqual([8, 7, 7, 7, 2, 5, 0]);
    expect(bars.map((b) => b.key)).toEqual(WEEK_DAYS.map((d) => d.day));
    expect(bars[0]?.title).toBe("пн, 26 окт.");
    expect(bars[6]?.title).toBe("вс, 1 нояб.");
  });

  it("groups a month by calendar weeks starting on Monday", () => {
    const monthDays: DailyBookings[] = dateRange("2026-11-01", "2026-11-30").map((day) => ({
      day,
      bot: 1,
      manual: day === "2026-11-03" ? 2 : 0,
    }));

    const bars = dayBars("month", monthDays);

    expect(bars).toHaveLength(6);
    expect(bars.map((b) => b.label)).toEqual([
      "1 нояб.",
      "2 нояб.",
      "9 нояб.",
      "16 нояб.",
      "23 нояб.",
      "30 нояб.",
    ]);
    expect(bars.map((b) => b.title)).toEqual([
      "1 нояб.",
      "2 – 8 нояб.",
      "9 – 15 нояб.",
      "16 – 22 нояб.",
      "23 – 29 нояб.",
      "30 нояб.",
    ]);
    expect(bars[0]?.total).toBe(1);
    expect(bars[1]).toMatchObject({ bot: 7, manual: 2, total: 9 });
  });

  it("groups a quarter across month boundaries with zero totals", () => {
    const quarterDays: DailyBookings[] = dateRange("2026-10-01", "2026-12-31").map((day) => ({
      day,
      bot: 0,
      manual: 0,
    }));

    const bars = dayBars("quarter", quarterDays);

    expect(bars).toHaveLength(14);
    expect(bars[0]?.title).toBe("1 – 4 окт.");
    expect(bars.find((b) => b.key === "2026-11-30")?.title).toBe("30 нояб. – 6 дек.");
    expect(bars[13]?.title).toBe("28 – 31 дек.");
    expect(bars.every((b) => b.total === 0)).toBe(true);
  });

  it("returns an empty array when days is empty", () => {
    expect(dayBars("week", [])).toEqual([]);
  });
});

describe("serviceRows", () => {
  it("formats the mockup services with shares relative to max revenue", () => {
    const rows = serviceRows(MOCKUP_SERVICES);

    expect(rows).toEqual([
      {
        id: "svc-1",
        name: `Общий массаж · 90${NBSP}мин`,
        count: "14 записей",
        sum: `168${NBSP}000${NBSP}₸`,
        share: 100,
      },
      {
        id: "svc-2",
        name: `Массаж спины · 60${NBSP}мин`,
        count: "15 записей",
        sum: `120${NBSP}000${NBSP}₸`,
        share: 71,
      },
      {
        id: "svc-3",
        name: `Шейно-воротниковая · 30${NBSP}мин`,
        count: "7 записей",
        sum: `35${NBSP}000${NBSP}₸`,
        share: 21,
      },
    ]);
  });

  it.each<[number, string]>([
    [1, "1 запись"],
    [3, "3 записи"],
    [11, "11 записей"],
    [21, "21 запись"],
  ])("formats plural count for %i appointments as %s", (appointments, expected) => {
    const [row] = serviceRows([
      { serviceId: "s", name: "Массаж", durationMin: 60, appointments, revenue: 1000 },
    ]);
    expect(row?.count).toBe(expected);
  });

  it("handles zero revenues, rounding and empty lists", () => {
    const zeroRows = serviceRows([
      { serviceId: "s1", name: "А", durationMin: 30, appointments: 2, revenue: 0 },
      { serviceId: "s2", name: "Б", durationMin: 45, appointments: 1, revenue: 0 },
    ]);
    expect(zeroRows.map((r) => r.share)).toEqual([0, 0]);
    expect(zeroRows.map((r) => r.sum)).toEqual([`0${NBSP}₸`, `0${NBSP}₸`]);

    const [rounded] = serviceRows([
      { serviceId: "s3", name: "В", durationMin: 60, appointments: 1, revenue: 1999.6 },
    ]);
    expect(rounded?.sum).toBe(`2${NBSP}000${NBSP}₸`);

    expect(serviceRows([])).toEqual([]);
  });
});

describe("repeatValue", () => {
  it.each<[RepeatClients, string]>([
    [{ clients: 34, repeatClients: 25, percent: 74 }, "74%"],
    [{ clients: 10, repeatClients: 0, percent: 0 }, "0%"],
    [{ clients: 0, repeatClients: 0, percent: null }, "нет данных"],
  ])("formats %o as %s", (repeat, expected) => {
    expect(repeatValue(repeat)).toBe(expected);
  });
});
