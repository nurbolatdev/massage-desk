// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { BusyHours } from "@/lib/data/reports";

import { BusyHoursHeatmap } from "./BusyHoursHeatmap";
import { MOCKUP_BUSY_HOURS } from "./testData";

afterEach(cleanup);

function renderHeatmap(busyHours: readonly BusyHours[]) {
  render(<BusyHoursHeatmap busyHours={busyHours} />);
  const region = screen.getByRole("region", { name: "Загруженность по часам" });
  const grid = region.querySelector('div[aria-hidden="true"].min-w-heatmap-min');
  if (!grid) throw new Error("heatmap grid not found");
  const rows = Array.from(grid.children) as HTMLElement[];
  return {
    region,
    grid: grid as HTMLElement,
    header: rows[0]!,
    dataRows: rows.slice(1),
  };
}

const texts = (el: Element) =>
  Array.from(el.children).map((child) => child.textContent);

describe("BusyHoursHeatmap", () => {
  it("draws the mockup grid with levels", () => {
    const { grid, header, dataRows } = renderHeatmap(MOCKUP_BUSY_HOURS);
    expect(grid.closest('[aria-hidden="true"]')).toBe(grid);
    expect(texts(header)).toEqual([
      "",
      "9",
      "10",
      "11",
      "12",
      "13",
      "14",
      "15",
      "16",
      "17",
      "18",
    ]);

    const monday = dataRows[0]!;
    expect(texts(monday)).toEqual([
      "Пн",
      "1",
      "3",
      "3",
      "2",
      "",
      "1",
      "2",
      "2",
      "3",
      "2",
    ]);
    const cells = Array.from(monday.children);
    expect(cells[2]!.className).toContain("bg-primary-mid");
    expect(cells[2]!.className).toContain("text-surface");
    expect(cells[5]!.className).toContain("bg-bg-page");
    expect(cells[5]!.className).not.toContain("border");
    expect(cells[1]!.className).toContain("bg-on-primary-muted");
    expect(cells[4]!.className).toContain("bg-stone-light");
  });

  it("shows a hidden legend and the peak hint", () => {
    const { region } = renderHeatmap(MOCKUP_BUSY_HOURS);
    const legendLabel = screen.getByText("Записей в час:");
    const legend = legendLabel.parentElement!;
    expect(legend.getAttribute("aria-hidden")).toBe("true");
    for (const label of ["0", "1", "2", "3+"]) {
      expect(legend.textContent).toContain(label);
    }
    expect(legend.querySelector(".border-line")).not.toBeNull();
    expect(
      within(region).getByText("Пик — 10:00–12:00 и 17:00–18:00."),
    ).toBeTruthy();
  });

  it("has a text table with the same numbers", () => {
    renderHeatmap(MOCKUP_BUSY_HOURS);
    const table = screen.getByRole("table", { name: "Загруженность по часам" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual([
      "День",
      ...[9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((h) => `${h}:00`),
    ]);
    const body = within(table).getAllByRole("row").slice(1);
    expect(body).toHaveLength(7);
    const cellTexts = (row: HTMLElement) =>
      [
        ...within(row).getAllByRole("rowheader"),
        ...within(row).getAllByRole("cell"),
      ].map((c) => c.textContent);
    expect(cellTexts(body[0]!)).toEqual([
      "Понедельник",
      "1",
      "3",
      "3",
      "2",
      "0",
      "1",
      "2",
      "2",
      "3",
      "2",
    ]);
    expect(cellTexts(body[6]!)).toEqual([
      "Воскресенье",
      ...Array<string>(10).fill("0"),
    ]);
  });

  it("draws an empty grid without bookings", () => {
    const { dataRows } = renderHeatmap([]);
    const cells = dataRows.flatMap((row) => Array.from(row.children).slice(1));
    expect(cells).toHaveLength(70);
    for (const cell of cells) {
      expect(cell.className).toContain("bg-bg-page");
      expect(cell.textContent).toBe("");
    }
    expect(screen.getByText("Пик — нет данных.")).toBeTruthy();
    const table = screen.getByRole("table", { name: "Загруженность по часам" });
    const body = within(table).getAllByRole("row").slice(1);
    expect(body).toHaveLength(7);
    for (const row of body) {
      for (const cell of within(row).getAllByRole("cell")) {
        expect(cell.textContent).toBe("0");
      }
    }
  });

  it("widens the hours to a late booking", () => {
    const late: BusyHours = {
      weekday: 2,
      appointments: Array.from({ length: 24 }, (_, h) => (h === 20 ? 1 : 0)),
    };
    const { header } = renderHeatmap([late]);
    const heads = texts(header);
    expect(heads[heads.length - 1]).toBe("20");
    const table = screen.getByRole("table", { name: "Загруженность по часам" });
    const columns = within(table).getAllByRole("columnheader");
    expect(columns.map((c) => c.textContent)).toContain("20:00");
  });
});
