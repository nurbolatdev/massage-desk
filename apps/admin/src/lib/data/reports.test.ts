import { describe, expect, it } from "vitest";

import { NBSP } from "@/lib/format";
import { MOCKUP_BUSY_HOURS, MOCKUP_FUNNEL, MOCKUP_SERVICES, WEEK_DAYS, dateRange } from "@/pages/overview/testData";

import {
  conversionText,
  funnelRows,
  handedText,
  heatLevel,
  heatmap,
  peakHint,
  bookingsColumn,
  bookingsTitle,
  dayBars,
  repeatValue,
  serviceRows,
  type BusyHours,
  type DailyBookings,
  type RepeatClients,
} from "./reports";
import type { StatsPeriod } from "./stats";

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

function hoursWith(entries: Array<[weekday: number, hour: number, count: number]>): BusyHours[] {
  const rows: BusyHours[] = [];
  for (const [weekday, hour, count] of entries) {
    let row = rows.find((item) => item.weekday === weekday);
    if (row === undefined) {
      row = { weekday, appointments: new Array<number>(24).fill(0) };
      rows.push(row);
    }
    row.appointments[hour] = count;
  }
  return rows;
}

describe("heatLevel", () => {
  it.each<[number, 0 | 1 | 2 | 3]>([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
    [7, 3],
  ])("maps %i to level %i", (count, level) => {
    expect(heatLevel(count)).toBe(level);
  });
});

describe("heatmap", () => {
  it("builds the mockup grid", () => {
    const map = heatmap(MOCKUP_BUSY_HOURS);

    expect(map.hours).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(map.rows).toHaveLength(7);
    expect(map.rows.map((r) => r.label)).toEqual(["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]);
    expect(map.rows[0]?.title).toBe("Понедельник");
    expect(map.rows[0]?.cells.map((c) => c.count)).toEqual([1, 3, 3, 2, 0, 1, 2, 2, 3, 2]);
    expect(map.rows[0]?.cells.map((c) => c.level)).toEqual([1, 3, 3, 2, 0, 1, 2, 2, 3, 2]);
    expect(map.rows[6]?.cells.every((c) => c.count === 0)).toBe(true);
    expect(map.peak).toBe("Пик — 10:00–12:00 и 17:00–18:00.");
  });

  it("widens the hours to bookings outside 9-18", () => {
    const map = heatmap(hoursWith([[2, 8, 1], [6, 20, 1]]));

    expect(map.hours).toHaveLength(13);
    expect(map.hours[0]).toBe(8);
    expect(map.hours[12]).toBe(20);
    expect(map.rows[1]?.cells[0]).toEqual({ hour: 8, count: 1, level: 1 });
    expect(map.rows[5]?.cells[12]).toEqual({ hour: 20, count: 1, level: 1 });
  });

  it("returns empty rows without data", () => {
    const map = heatmap([]);

    expect(map.rows).toHaveLength(7);
    for (const row of map.rows) {
      expect(row.cells).toHaveLength(10);
      expect(row.cells.every((c) => c.count === 0 && c.level === 0)).toBe(true);
    }
    expect(map.peak).toBe("Пик — нет данных.");
  });

  it("matches rows by weekday, not by position", () => {
    const map = heatmap(hoursWith([[3, 10, 2], [1, 9, 1]]));

    expect(map.rows.map((r) => r.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(map.rows[0]?.cells[0]?.count).toBe(1);
    expect(map.rows[2]?.cells[1]?.count).toBe(2);
    expect(map.rows[1]?.cells.every((c) => c.count === 0)).toBe(true);
  });
});

describe("peakHint", () => {
  it("names a single hour", () => {
    expect(peakHint(hoursWith([[1, 14, 1]]))).toBe("Пик — 14:00–15:00.");
  });

  it("ends the last hour at 24:00", () => {
    expect(peakHint(hoursWith([[1, 23, 1]]))).toBe("Пик — 23:00–24:00.");
  });

  it("keeps the three biggest ranges", () => {
    const hint = peakHint(hoursWith([[1, 9, 5], [1, 11, 5], [1, 13, 5], [1, 15, 6]]));
    expect(hint).toBe("Пик — 9:00–10:00, 11:00–12:00 и 15:00–16:00.");
  });

  it("merges consecutive hours and drops weak ones", () => {
    expect(peakHint(hoursWith([[1, 10, 4], [1, 11, 4], [1, 15, 1]]))).toBe("Пик — 10:00–12:00.");
  });
});

describe("funnelRows", () => {
  it("builds the mockup funnel", () => {
    const rows = funnelRows(MOCKUP_FUNNEL);

    expect(rows.map((r) => r.key)).toEqual(["wrote", "offeredTime", "booked", "came"]);
    expect(rows.map((r) => r.label)).toEqual(["Написали", "Бот предложил время", "Записались", "Пришли"]);
    expect(rows.map((r) => r.value)).toEqual(["58", "нет данных", "36", "34"]);
    expect(rows.map((r) => r.share)).toEqual([100, 0, 62, 59]);
    expect(rows.map((r) => r.tone)).toEqual(["stone-light", "brand-mid", "primary-mid", "primary"]);
  });

  it("shows an offered time when the server sends it", () => {
    const rows = funnelRows({ ...MOCKUP_FUNNEL, offeredTime: 47 });
    expect(rows[1]?.value).toBe("47");
    expect(rows[1]?.share).toBe(81);
  });

  it("has empty bars when nobody wrote", () => {
    const rows = funnelRows({ ...MOCKUP_FUNNEL, wrote: 0, booked: 0, came: 0 });
    expect(rows.map((r) => r.share)).toEqual([0, 0, 0, 0]);
    expect(rows.map((r) => r.value)).toEqual(["0", "нет данных", "0", "0"]);
  });
});

describe("funnel chips", () => {
  it("formats conversion and handed over conversations", () => {
    expect(conversionText(62)).toBe("Конверсия 62%");
    expect(conversionText(0)).toBe("Конверсия 0%");
    expect(conversionText(null)).toBe("Конверсия: нет данных");
    expect(handedText(5)).toBe("Передано мастеру: 5");
  });
});
