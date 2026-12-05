import { describe, expect, it } from "vitest";

import {
  NBSP,
  formatDateNumeric,
  formatDayMonth,
  formatDayMonthAbbr,
  formatDayMonthShort,
  formatDayMonthYear,
  formatPeriodRange,
  formatResponseTime,
  formatTime,
  formatWeekdayDayMonth,
  plural,
} from "./format";

const TZ = "Asia/Tashkent";

describe("formatTime", () => {
  it("shows the time in the master's zone without a leading zero", () => {
    expect(formatTime(new Date("2026-11-03T04:00:00Z"), TZ)).toBe("9:00");
    expect(formatTime(new Date("2026-11-03T05:30:00Z"), TZ)).toBe("10:30");
  });
});

describe("day formats", () => {
  it("formats a day and a short date", () => {
    expect(formatDayMonth("2026-11-08")).toBe("8 ноября");
    expect(formatDayMonthShort(new Date("2026-11-02T05:00:00Z"), TZ)).toBe("2 нояб.");
    expect(formatDayMonthYear("2025-10-12")).toBe("12 окт. 2025 г.");
    expect(formatDayMonthAbbr("2026-10-12")).toBe("12 окт.");
    expect(formatWeekdayDayMonth("2026-11-02")).toBe("пн, 2 нояб.");
  });
});

describe("plural", () => {
  it("picks the Russian form", () => {
    const form = (n: number) => plural(n, "запись", "записи", "записей");
    expect([1, 3, 5, 11, 21].map(form)).toEqual(["запись", "записи", "записей", "записей", "запись"]);
  });
});

describe("formatResponseTime", () => {
  it.each([
    [0, `0${NBSP}сек`],
    [14, `14${NBSP}сек`],
    [59, `59${NBSP}сек`],
    [60, `1${NBSP}мин`],
    [89, `1${NBSP}мин`],
    [90, `2${NBSP}мин`],
    [3569, `59${NBSP}мин`],
    [3570, `1${NBSP}ч`],
    [5400, `2${NBSP}ч`],
    [90000, `25${NBSP}ч`],
  ])("formats %i seconds as %s", (seconds, expected) => {
    expect(formatResponseTime(seconds)).toBe(expected);
  });
});

describe("formatPeriodRange", () => {
  it.each([
    ["2026-10-26", "2026-11-01", "26 октября – 1 ноября 2026"],
    ["2026-11-02", "2026-11-08", "2 – 8 ноября 2026"],
    ["2026-11-01", "2026-11-30", "1 – 30 ноября 2026"],
    ["2026-10-01", "2026-12-31", "1 октября – 31 декабря 2026"],
    ["2025-12-29", "2026-01-04", "29 декабря 2025 – 4 января 2026"],
  ])("formats %s..%s as %s", (from, to, expected) => {
    expect(formatPeriodRange(from, to)).toBe(expected);
  });
});

describe("formatDateNumeric", () => {
  it("writes a calendar day as dd.MM.yyyy", () => {
    expect(formatDateNumeric("2026-11-01")).toBe("01.11.2026");
    expect(formatDateNumeric("2025-12-31")).toBe("31.12.2025");
  });
});
