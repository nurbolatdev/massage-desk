import { describe, expect, it } from "vitest";

import { toCsv, type CsvRow } from "@/lib/csv";
import { MOCKUP_ACTIVITY, MOCKUP_OVERVIEW } from "@/pages/overview/testData";

import { overviewCsv, overviewCsvFileName } from "./overviewCsv";

function row(rows: CsvRow[], first: string): CsvRow {
  const found = rows.find((r) => r[0] === first);
  if (!found) throw new Error(`no row ${first}`);
  return found;
}

function after(rows: CsvRow[], title: string, offset: number): CsvRow | undefined {
  const index = rows.findIndex((r) => r[0] === title && r.length === 1);
  if (index < 0) throw new Error(`no section ${title}`);
  return rows[index + offset];
}

const rows = overviewCsv(MOCKUP_OVERVIEW, MOCKUP_ACTIVITY);

describe("overviewCsv", () => {
  it("names the file by the period", () => {
    expect(overviewCsvFileName(MOCKUP_OVERVIEW)).toBe("massage-desk-overview-2026-10-26-2026-11-01.csv");
  });

  it("falls back to a plain file name when the days are not ISO dates", () => {
    expect(overviewCsvFileName({ from: "26.10.2026", to: "2026-11-01" })).toBe(
      "massage-desk-overview.csv",
    );
  });

  it("throws from the section helper when the title is missing", () => {
    expect(() => after(rows, "Нет такого раздела", 1)).toThrow("no section");
  });

  it("writes нет данных for missing previous percents and rounds fractions", () => {
    const overview = {
      ...MOCKUP_OVERVIEW,
      previous: {
        ...MOCKUP_OVERVIEW.previous,
        botPercent: null,
        noShowPercent: null,
        revenue: 288400.6,
      },
      services: MOCKUP_OVERVIEW.services.map((s) =>
        s.name === "Общий массаж" ? { ...s, revenue: 1234.5 } : s,
      ),
    };
    const out = overviewCsv(overview, MOCKUP_ACTIVITY);
    expect(row(out, "Записал бот, %")).toEqual(["Записал бот, %", 83, "нет данных"]);
    expect(row(out, "Не пришли, %")).toEqual(["Не пришли, %", 6, "нет данных"]);
    expect(row(out, "Доход, ₸")).toEqual(["Доход, ₸", 323000, 288401]);
    expect(row(out, "Общий массаж")).toEqual(["Общий массаж", 90, 14, 1235]);
  });

  it("starts with the title and time zone", () => {
    expect(rows.slice(0, 3)).toEqual([["Обзор"], ["Часовой пояс", "Asia/Tashkent"], []]);
  });

  it("summarises the period against the previous one", () => {
    expect(row(rows, "Показатель")).toEqual(["Показатель", "Период", "Предыдущий период"]);
    expect(row(rows, "С")).toEqual(["С", "26.10.2026", "19.10.2026"]);
    expect(row(rows, "По")).toEqual(["По", "01.11.2026", "25.10.2026"]);
    expect(row(rows, "Записей")).toEqual(["Записей", 36, 31]);
    expect(row(rows, "Записал бот")).toEqual(["Записал бот", 30, 25]);
    expect(row(rows, "Вручную")).toEqual(["Вручную", 6, 6]);
    expect(row(rows, "Записал бот, %")).toEqual(["Записал бот, %", 83, 81]);
    expect(row(rows, "Визиты")).toEqual(["Визиты", 34, 30]);
    expect(row(rows, "Не пришли")).toEqual(["Не пришли", 2, 1]);
    expect(row(rows, "Не пришли, %")).toEqual(["Не пришли, %", 6, 3]);
    expect(row(rows, "Доход, ₸")).toEqual(["Доход, ₸", 323000, 288400]);
    expect(row(rows, "Первый ответ, сек")).toEqual(["Первый ответ, сек", 14, 20]);
  });

  it("lists every day with bot, manual and total", () => {
    expect(after(rows, "Записи по дням", 1)).toEqual(["Дата", "Бот", "Вручную", "Всего"]);
    const start = rows.findIndex((r) => r[0] === "Записи по дням") + 2;
    const days = rows.slice(start, start + 7);
    expect(days[0]).toEqual(["26.10.2026", 7, 1, 8]);
    expect(days[6]).toEqual(["01.11.2026", 0, 0, 0]);
    expect(rows[start + 7]).toEqual([]);
  });

  it("lists services and repeat clients", () => {
    expect(row(rows, "Общий массаж")).toEqual(["Общий массаж", 90, 14, 168000]);
    expect(row(rows, "Шейно-воротниковая")).toEqual(["Шейно-воротниковая", 30, 7, 35000]);
    expect(after(rows, "Повторные клиенты", 1)).toEqual(["Клиентов", "Повторных", "Повторные, %"]);
    expect(after(rows, "Повторные клиенты", 2)).toEqual([34, 25, 74]);
  });

  it("writes busy hours by weekday", () => {
    const header = row(rows, "День");
    expect(header).toHaveLength(11);
    expect(header[1]).toBe("9:00");
    expect(header[10]).toBe("18:00");
    expect(row(rows, "Понедельник")).toEqual(["Понедельник", 1, 3, 3, 2, 0, 1, 2, 2, 3, 2]);
    expect(row(rows, "Воскресенье")).toEqual(["Воскресенье", ...Array<number>(10).fill(0)]);
  });

  it("writes the funnel", () => {
    expect(row(rows, "Написали")).toEqual(["Написали", "58"]);
    expect(row(rows, "Бот предложил время")).toEqual(["Бот предложил время", "нет данных"]);
    expect(row(rows, "Записались")).toEqual(["Записались", "36"]);
    expect(row(rows, "Пришли")).toEqual(["Пришли", "34"]);
    expect(row(rows, "Конверсия, %")).toEqual(["Конверсия, %", 62]);
    expect(row(rows, "Передано мастеру")).toEqual(["Передано мастеру", 5]);
    expect(rows[rows.length - 1]).toEqual(["Передано мастеру", 5]);
  });

  it("writes нет данных for null values and rounds money", () => {
    const overview = {
      ...MOCKUP_OVERVIEW,
      current: { ...MOCKUP_OVERVIEW.current, botPercent: null, noShowPercent: null, revenue: 1234.5 },
      repeatClients: { ...MOCKUP_OVERVIEW.repeatClients, percent: null },
    };
    const activity = {
      ...MOCKUP_ACTIVITY,
      firstResponse: { medianSeconds: null, previousMedianSeconds: 59.6 },
      funnel: { ...MOCKUP_ACTIVITY.funnel, conversionPercent: null },
    };
    const out = overviewCsv(overview, activity);
    expect(row(out, "Записал бот, %")).toEqual(["Записал бот, %", "нет данных", 81]);
    expect(row(out, "Доход, ₸")).toEqual(["Доход, ₸", 1235, 288400]);
    expect(row(out, "Первый ответ, сек")).toEqual(["Первый ответ, сек", "нет данных", 60]);
    expect(after(out, "Повторные клиенты", 2)).toEqual([34, 25, "нет данных"]);
    expect(row(out, "Конверсия, %")).toEqual(["Конверсия, %", "нет данных"]);
  });

  it("keeps a section header when there are no services", () => {
    const out = overviewCsv({ ...MOCKUP_OVERVIEW, services: [] }, MOCKUP_ACTIVITY);
    expect(after(out, "Доход по услугам", 1)).toEqual(["Услуга", "Длительность, мин", "Записей", "Доход, ₸"]);
    expect(after(out, "Доход по услугам", 2)).toEqual([]);
  });

  it("produces the file text", () => {
    const text = toCsv(rows);
    expect(text.startsWith("﻿Обзор\r\n")).toBe(true);
    expect(text).toContain("\r\nДоход, ₸;323000;288400\r\n");
    expect(text).toContain("\r\nПонедельник;1;3;3;2;0;1;2;2;3;2\r\n");
    expect(text.endsWith("Передано мастеру;5\r\n")).toBe(true);
  });
});
