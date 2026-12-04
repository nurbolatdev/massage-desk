import { describe, expect, it } from "vitest";

import { NBSP } from "@/lib/format";

import {
  botKpi,
  countNote,
  dashboardView,
  kpis,
  noShowKpi,
  periodLine,
  previousLabel,
  responseKpi,
  revenueNote,
} from "./dashboard";
import type { ActivityStats, KpiTone, OverviewStats, StatsPeriod } from "./stats";

const overviewFixture: OverviewStats = {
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
  days: [],
  services: [],
  repeatClients: {
    clients: 28,
    repeatClients: 19,
    percent: 68,
  },
};

const activityFixture: ActivityStats = {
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
  busyHours: [],
  funnel: {
    wrote: 58,
    offeredTime: null,
    booked: 36,
    came: 34,
    handedToMaster: 5,
    conversionPercent: 62,
  },
};

describe("periodLine", () => {
  it.each<[Pick<OverviewStats, "period" | "from" | "to">, string]>([
    [
      { period: "week", from: "2026-10-26", to: "2026-11-01" },
      "26 октября – 1 ноября 2026 · сравнение с прошлой неделей",
    ],
    [
      { period: "month", from: "2026-11-01", to: "2026-11-30" },
      "1 – 30 ноября 2026 · сравнение с прошлым месяцем",
    ],
    [
      { period: "quarter", from: "2026-10-01", to: "2026-12-31" },
      "1 октября – 31 декабря 2026 · сравнение с прошлым кварталом",
    ],
  ])("formats %o as %s", (stats, expected) => {
    expect(periodLine(stats)).toBe(expected);
  });
});

describe("previousLabel", () => {
  it("returns the previous-period button label for each period", () => {
    expect(previousLabel("week")).toBe("Прошлая неделя");
    expect(previousLabel("month")).toBe("Прошлый месяц");
    expect(previousLabel("quarter")).toBe("Прошлый квартал");
  });
});

describe("countNote", () => {
  it.each<[number, number, StatsPeriod, string, KpiTone]>([
    [36, 31, "week", "+5 к прошлой неделе", "good"],
    [28, 31, "week", "-3 к прошлой неделе", "neutral"],
    [5, 5, "week", "столько же", "neutral"],
    [4, 0, "month", "+4 к прошлому месяцу", "good"],
    [0, 3, "quarter", "-3 к прошлому кварталу", "neutral"],
  ])("formats (%i, %i, %s) as %s (%s)", (current, previous, period, text, tone) => {
    expect(countNote(current, previous, period)).toEqual({ text, tone });
  });
});

describe("revenueNote", () => {
  it.each<[number, number, StatsPeriod, string, KpiTone]>([
    [323000, 288400, "week", "+12%", "good"],
    [90000, 100000, "week", "-10%", "neutral"],
    [100000, 100000, "week", "столько же", "neutral"],
    [100200, 100000, "week", "столько же", "neutral"],
    [99800, 100000, "week", "столько же", "neutral"],
    [0, 0, "week", "столько же", "neutral"],
    [8000, 0, "week", `+8${NBSP}000${NBSP}₸ к прошлой неделе`, "good"],
    [8000, 0, "month", `+8${NBSP}000${NBSP}₸ к прошлому месяцу`, "good"],
    [0, 5000, "week", "-100%", "neutral"],
  ])("formats (%i, %i, %s) as %s (%s)", (current, previous, period, text, tone) => {
    expect(revenueNote(current, previous, period)).toEqual({ text, tone });
  });
});

describe("botKpi", () => {
  it.each<[number | null, string | null, string, KpiTone]>([
    [83, "83%", "цель ≥ 70% — выполнено", "good"],
    [70, "70%", "цель ≥ 70% — выполнено", "good"],
    [69, "69%", "цель ≥ 70% — не выполнено", "attention"],
    [null, null, "цель ≥ 70%", "neutral"],
  ])("builds KPI for %s", (percent, value, note, tone) => {
    expect(botKpi(percent)).toEqual({
      label: "Записал бот",
      value,
      note,
      tone,
    });
  });
});

describe("responseKpi", () => {
  it.each<[number | null, string | null, string, KpiTone]>([
    [14, `14${NBSP}сек`, `цель < 1${NBSP}мин — выполнено`, "good"],
    [59, `59${NBSP}сек`, `цель < 1${NBSP}мин — выполнено`, "good"],
    [60, `1${NBSP}мин`, `цель < 1${NBSP}мин — не выполнено`, "attention"],
    [null, null, `цель < 1${NBSP}мин`, "neutral"],
  ])("builds KPI for %s seconds", (seconds, value, note, tone) => {
    expect(responseKpi(seconds)).toEqual({
      label: "Первый ответ",
      value,
      note,
      tone,
    });
  });
});

describe("noShowKpi", () => {
  it.each<[number, number | null, string, string | null, KpiTone]>([
    [2, 6, "2", "6% записей", "attention"],
    [0, 0, "0", "0% записей", "neutral"],
    [0, null, "0", null, "neutral"],
  ])("builds KPI for (%i, %s)", (noShows, percent, value, note, tone) => {
    expect(noShowKpi(noShows, percent)).toEqual({
      label: "Не пришли",
      value,
      note,
      tone,
    });
  });
});

describe("kpis", () => {
  it("builds the five dashboard KPIs in mockup order", () => {
    const result = kpis(overviewFixture, activityFixture);
    expect(result.map((item) => item.label)).toEqual([
      "Записей",
      "Доход",
      "Записал бот",
      "Первый ответ",
      "Не пришли",
    ]);
    expect(result.map((item) => item.value)).toEqual([
      "36",
      `323${NBSP}000${NBSP}₸`,
      "83%",
      `14${NBSP}сек`,
      "2",
    ]);
    expect(result.map((item) => item.note)).toEqual([
      "+5 к прошлой неделе",
      "+12%",
      "цель ≥ 70% — выполнено",
      `цель < 1${NBSP}мин — выполнено`,
      "6% записей",
    ]);
    expect(result.map((item) => item.tone)).toEqual([
      "good",
      "good",
      "good",
      "good",
      "attention",
    ]);
  });
});

describe("dashboardView", () => {
  it("picks loading, error, offline, empty, and ready states", () => {
    expect(dashboardView({ hasData: false, error: null, paused: false, empty: false })).toBe(
      "loading",
    );
    expect(
      dashboardView({ hasData: false, error: new Error("boom"), paused: false, empty: false }),
    ).toBe("error");
    expect(dashboardView({ hasData: false, error: null, paused: true, empty: false })).toBe(
      "offline",
    );
    expect(
      dashboardView({ hasData: true, error: new Error("bg"), paused: false, empty: false }),
    ).toBe("ready");
    expect(dashboardView({ hasData: true, error: null, paused: false, empty: true })).toBe("empty");
    expect(
      dashboardView({ hasData: true, error: new Error("bg"), paused: false, empty: true }),
    ).toBe("empty");
  });
});
