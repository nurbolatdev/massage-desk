// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import type { Chip, WebhookRow } from "@/lib/data/webhooks";

import { WebhookLogTable } from "./WebhookLogTable";

afterEach(cleanup);

const OK: Chip = { label: "OK", tone: "success" };
const PROCESSED: Chip = { label: "Обработано", tone: "success" };

function makeRow(id: string, over: Partial<WebhookRow>): WebhookRow {
  return {
    id,
    time: "09:12:03",
    kind: "message · text",
    signature: OK,
    status: PROCESSED,
    reason: null,
    duration: "412",
    ...over,
  };
}

const ROWS: WebhookRow[] = [
  makeRow("1", {}),
  makeRow("2", { time: "09:03:40", kind: "message · interactive", duration: "388" }),
  makeRow("3", {
    time: "08:05:51",
    status: { label: "Ошибка", tone: "danger" },
    reason: "SomeException",
    duration: "1 204",
  }),
  makeRow("4", { time: "07:41:22", kind: "status · delivered", duration: "35" }),
  makeRow("5", {
    time: "03:17:09",
    kind: "неизвестный источник",
    signature: { label: "Неверная", tone: "danger" },
    status: { label: "Отклонено", tone: "neutral" },
    duration: "2",
  }),
];

function bodyRows() {
  return screen.getAllByRole("row").slice(1);
}

describe("WebhookLogTable", () => {
  it("renders the named table with the columns of the log", () => {
    render(<WebhookLogTable rows={ROWS} />);

    const table = screen.getByRole("table", { name: "Вебхуки WhatsApp" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Время", "Тип", "Подпись", "Обработка", "мс"]);
  });

  it("renders the rows in the given order", () => {
    render(<WebhookLogTable rows={ROWS} />);

    expect(
      bodyRows().map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["09:12:03", "message · text", "OK", "Обработано", "412"],
      ["09:03:40", "message · interactive", "OK", "Обработано", "388"],
      ["08:05:51", "message · text", "OK", "ОшибкаSomeException", "1 204"],
      ["07:41:22", "status · delivered", "OK", "Обработано", "35"],
      ["03:17:09", "неизвестный источник", "Неверная", "Отклонено", "2"],
    ]);
  });

  it("colours the chips by tone", () => {
    render(
      <WebhookLogTable
        rows={[...ROWS, makeRow("6", { status: { label: "Получено", tone: "info" } })]}
      />,
    );

    expect(screen.getAllByText("Обработано")[0]?.className).toContain(
      "bg-primary-soft text-primary-strong",
    );
    expect(screen.getByText("Ошибка").className).toContain("bg-danger-soft text-danger-strong");
    expect(screen.getByText("Отклонено").className).toContain(
      "bg-neutral-soft text-neutral-strong",
    );
    expect(screen.getByText("Получено").className).toContain("bg-info-soft text-info-strong");
  });

  it("adds the reason only to rows that have one", () => {
    render(<WebhookLogTable rows={ROWS} />);

    expect(bodyRows().map((row) => within(row).queryByText("SomeException") !== null)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it("lets the keyboard reach the scrollable frame", () => {
    render(<WebhookLogTable rows={ROWS} />);

    const frame = screen.getByRole("group", { name: "Вебхуки WhatsApp" });
    frame.focus();
    expect(document.activeElement).toBe(frame);
  });
});
