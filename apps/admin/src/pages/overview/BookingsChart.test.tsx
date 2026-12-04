// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BookingsChart } from "./BookingsChart";
import { MONTH_DAYS, WEEK_DAYS } from "./testData";

vi.mock("recharts", async (importOriginal) =>
  (await import("./testData")).withFixedChartSize(await importOriginal<typeof import("recharts")>()),
);

afterEach(cleanup);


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
