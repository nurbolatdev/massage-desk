// @vitest-environment jsdom
import { addDays } from "@massage-desk/shared";
import { cleanup, render, screen, within } from "@testing-library/react";
import { cloneElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DailyBookings } from "@/lib/data/reports";

import { BookingsChart } from "./BookingsChart";

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return {
    ...actual,
    ResponsiveContainer: ({
      children,
    }: {
      children: ReactElement<{ width?: number; height?: number }>;
    }) => cloneElement(children, { width: 560, height: 200 }),
  };
});

afterEach(cleanup);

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

const MONTH_DAYS: DailyBookings[] = dateRange("2026-11-01", "2026-11-30").map((day) => ({
  day,
  bot: 1,
  manual: day === "2026-11-03" ? 2 : 0,
}));

describe("BookingsChart", () => {
  it("renders the weekly chart, legend and accessible table", () => {
    const { container } = render(<BookingsChart period="week" days={WEEK_DAYS} />);

    const region = screen.getByRole("region", { name: "Записи по дням" });
    const legend = within(region).getByRole("list");
    expect(within(legend).getAllByRole("listitem").map((el) => el.textContent)).toEqual([
      "Бот",
      "Вручную",
    ]);

    const table = within(region).getByRole("table", { name: "Записи по дням" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(8);
    expect(
      within(rows[0]!).getAllByRole("columnheader").map((el) => el.textContent),
    ).toEqual(["День", "Бот", "Вручную", "Всего"]);
    expect(rows.slice(1)).toHaveLength(7);
    expect(
      Array.from(rows[1]!.querySelectorAll("th, td"), (el) => el.textContent),
    ).toEqual(["пн, 26 окт.", "7", "1", "8"]);
    expect(
      Array.from(rows[7]!.querySelectorAll("th, td"), (el) => el.textContent),
    ).toEqual(["вс, 1 нояб.", "0", "0", "0"]);

    const chartWrapper = container.querySelector('[aria-hidden="true"].h-chart');
    expect(chartWrapper).not.toBeNull();

    const svg = chartWrapper?.querySelector("svg");
    expect(svg).not.toBeNull();
    const svgTexts = Array.from(svg?.querySelectorAll("text") ?? [], (el) => el.textContent);
    for (const dayLabel of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]) {
      expect(svgTexts).toContain(dayLabel);
    }
    for (const totalLabel of ["8", "7", "2", "5", "0"]) {
      expect(svgTexts).toContain(totalLabel);
    }

    expect(svg?.querySelector('[fill="var(--color-primary)"]')).not.toBeNull();
    expect(svg?.querySelector('[fill="var(--color-manual-border)"]')).not.toBeNull();
    expect(svg?.querySelector('[stroke="var(--color-line)"]')).not.toBeNull();
    expect(svg?.querySelector("text.fill-text-strong.text-label")).not.toBeNull();
    expect(svg?.querySelector("text.fill-muted.text-secondary")).not.toBeNull();
  });

  it("groups a month into weekly bars", () => {
    render(<BookingsChart period="month" days={MONTH_DAYS} />);

    const region = screen.getByRole("region", { name: "Записи по неделям" });
    const table = within(region).getByRole("table", { name: "Записи по неделям" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[0]!).getAllByRole("columnheader")[0]?.textContent).toBe("Неделя");
    expect(rows.slice(1)).toHaveLength(6);
    expect(rows[2]?.querySelector("th")?.textContent).toBe("2 – 8 нояб.");
  });
});
