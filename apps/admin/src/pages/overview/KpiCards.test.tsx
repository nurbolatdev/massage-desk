// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { NBSP } from "@/lib/format";
import { NO_DATA, type Kpi } from "@/lib/data/stats";

import { KpiCards, KpiCardsSkeleton } from "./KpiCards";

afterEach(cleanup);

const MOCKUP_ITEMS: readonly Kpi[] = [
  { label: "Записей", value: "36", note: "+5 к прошлой неделе", tone: "good" },
  { label: "Доход", value: `323${NBSP}000${NBSP}₸`, note: "+12%", tone: "good" },
  { label: "Записал бот", value: "83%", note: "цель ≥ 70% — выполнено", tone: "good" },
  {
    label: "Первый ответ",
    value: `14${NBSP}сек`,
    note: `цель < 1${NBSP}мин — выполнено`,
    tone: "good",
  },
  { label: "Не пришли", value: "2", note: "6% записей", tone: "attention" },
];

describe("KpiCards", () => {
  it("renders five items with dt texts in order, values and notes", () => {
    const { container } = render(<KpiCards items={MOCKUP_ITEMS} />);

    const dts = Array.from(container.querySelectorAll("dt"), (el) => el.textContent);
    expect(dts).toEqual(["Записей", "Доход", "Записал бот", "Первый ответ", "Не пришли"]);

    const definitions = screen.getAllByRole("definition").map((el) => el.textContent);
    expect(definitions).toEqual([
      "36",
      "+5 к прошлой неделе",
      `323${NBSP}000 ₸`,
      "+12%",
      "83%",
      "цель ≥ 70% — выполнено",
      `14${NBSP}сек`,
      `цель < 1${NBSP}мин — выполнено`,
      "2",
      "6% записей",
    ]);
  });

  it("shows no-data text when value is null", () => {
    render(
      <KpiCards
        items={[
          { label: "Первый ответ", value: null, note: `цель < 1${NBSP}мин`, tone: "neutral" },
        ]}
      />,
    );

    const noData = screen.getByText(NO_DATA);
    expect(noData.tagName).toBe("DD");
    expect(noData.classList.contains("text-subtitle")).toBe(true);
    expect(noData.classList.contains("text-muted")).toBe(true);
    expect(screen.getAllByRole("definition")).toHaveLength(2);
  });

  it("keeps the number whole and lets only the sign wrap", () => {
    const { container } = render(
      <KpiCards
        items={[
          { label: "Доход", value: `12${NBSP}500${NBSP}000${NBSP}₸`, note: null, tone: "neutral" },
          { label: "Записал бот", value: "83%", note: null, tone: "neutral" },
          { label: "Первый ответ", value: `14${NBSP}сек`, note: null, tone: "neutral" },
        ]}
      />,
    );

    const values = Array.from(container.querySelectorAll("dd"), (el) => el.textContent);
    expect(values).toEqual([`12${NBSP}500${NBSP}000 ₸`, "83%", `14${NBSP}сек`]);
  });

  it("renders no second dd when note is null", () => {
    const { container } = render(
      <KpiCards items={[{ label: "Не пришли", value: "0", note: null, tone: "neutral" }]} />,
    );

    const dds = container.querySelectorAll("dd");
    expect(dds).toHaveLength(1);
    expect(dds[0]?.textContent).toBe("0");
  });

  it("colours the note by tone", () => {
    render(
      <KpiCards
        items={[
          { label: "Записей", value: "36", note: "+5 к прошлой неделе", tone: "good" },
          { label: "Не пришли", value: "2", note: "6% записей", tone: "attention" },
          { label: "Доход", value: `100${NBSP}000${NBSP}₸`, note: "столько же", tone: "neutral" },
        ]}
      />,
    );

    expect(screen.getByText("+5 к прошлой неделе").classList.contains("text-primary-strong")).toBe(
      true,
    );
    expect(screen.getByText("6% записей").classList.contains("text-accent-strong")).toBe(true);
    expect(screen.getByText("столько же").classList.contains("text-muted")).toBe(true);
  });
});

describe("KpiCardsSkeleton", () => {
  it("marks the row busy and announces loading", () => {
    const { container } = render(<KpiCardsSkeleton />);

    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).not.toBeNull();
    expect(busy?.querySelectorAll(":scope > div")).toHaveLength(5);
    expect(busy?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(15);
    expect(screen.getByText("Загрузка…")).toBeTruthy();
  });
});
