import { describe, expect, it } from "@jest/globals";

import {
  formatDayMonth,
  formatDayMonthShort,
  formatDayTitle,
  formatPhone,
  formatSpan,
  formatTime,
  formatTimeShort,
  formatWeekday,
  plural,
} from "./format";

describe("formatTime", () => {
  it("formats in the given zone", () => {
    expect(formatTime(new Date("2026-11-03T05:00:00Z"), "Asia/Tashkent")).toBe("10:00");
  });
});

describe("formatTimeShort", () => {
  it("drops the leading zero while formatTime keeps it", () => {
    const instant = new Date("2026-11-03T04:00:00Z");
    expect(formatTimeShort(instant, "Asia/Tashkent")).toBe("9:00");
    expect(formatTime(instant, "Asia/Tashkent")).toBe("09:00");
  });
});

describe("formatDayTitle", () => {
  it("uses the given zone for the day", () => {
    const instant = new Date("2026-11-03T20:00:00Z");
    expect(formatDayTitle(instant, "Asia/Tashkent")).toBe("Среда, 4 ноября");
    expect(formatDayTitle(instant, "UTC")).toBe("Вторник, 3 ноября");
  });
});

describe("plural", () => {
  const f = (n: number) => plural(n, "один", "мало", "много");
  it("picks the Russian form", () => {
    expect([1, 21].map(f)).toEqual(["один", "один"]);
    expect([2, 4, 22].map(f)).toEqual(["мало", "мало", "мало"]);
    expect([0, 5, 11, 12, 14, 25].map(f)).toEqual(Array(6).fill("много"));
  });
});

describe("formatSpan", () => {
  it("formats minutes, hours and halves", () => {
    expect(formatSpan(25)).toBe("25\u00a0мин");
    expect(formatSpan(60)).toBe("1\u00a0час");
    expect(formatSpan(90)).toBe("1,5\u00a0часа");
    expect(formatSpan(120)).toBe("2\u00a0часа");
    expect(formatSpan(300)).toBe("5\u00a0часов");
    expect(formatSpan(75)).toBe("1\u00a0ч 15\u00a0мин");
  });
});

describe("formatWeekday and formatDayMonth", () => {
  const instant = new Date("2026-11-02T05:00:00Z");
  it("name the day in the given zone", () => {
    expect(formatWeekday(instant, "Asia/Tashkent")).toBe("Понедельник");
    expect(formatDayMonth(instant, "Asia/Tashkent")).toBe("2 ноября");
  });
});

describe("formatDayMonthShort", () => {
  it("shortens the month in the given zone", () => {
    expect(formatDayMonthShort(new Date("2026-10-30T05:00:00Z"), "Asia/Almaty")).toBe("30 окт.");
    expect(formatDayMonthShort(new Date("2026-05-04T05:00:00Z"), "Asia/Almaty")).toBe("4 мая");
  });
});

describe("formatPhone", () => {
  it("groups a +7 number with non-breaking spaces", () => {
    expect(formatPhone("+77774102209")).toBe("+7\u00a0777\u00a0410\u00a022\u00a009");
  });

  it("leaves other strings as they are", () => {
    expect(formatPhone("+998901234567")).toBe("+998901234567");
    expect(formatPhone("")).toBe("");
  });
});
