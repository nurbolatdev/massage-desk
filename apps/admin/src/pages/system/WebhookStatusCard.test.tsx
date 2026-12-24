// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { WebhookStatusCard } from "./WebhookStatusCard";

afterEach(cleanup);

describe("WebhookStatusCard", () => {
  it("shows the chip and the text in a named region", () => {
    render(
      <WebhookStatusCard
        status={{
          label: "Работает",
          tone: "success",
          text: "последнее событие 2 мин назад · подпись проверяется",
        }}
      />,
    );

    const card = within(screen.getByRole("region", { name: "Вебхук WhatsApp" }));
    expect(card.getByRole("heading", { name: "Вебхук WhatsApp" })).toBeTruthy();
    expect(card.getByText("Работает").className).toContain("bg-primary-soft");
    expect(card.getByText("последнее событие 2 мин назад · подпись проверяется")).toBeTruthy();
  });
});
