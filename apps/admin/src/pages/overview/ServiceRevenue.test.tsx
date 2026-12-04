// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { RepeatClients, ServiceRevenueItem } from "@/lib/data/reports";
import { NBSP } from "@/lib/format";

import { ServiceRevenue } from "./ServiceRevenue";
import { ShareBar } from "./ShareBar";

afterEach(cleanup);

const MOCKUP_SERVICES: ServiceRevenueItem[] = [
  { serviceId: "svc-1", name: "Общий массаж", durationMin: 90, appointments: 14, revenue: 168000 },
  { serviceId: "svc-2", name: "Массаж спины", durationMin: 60, appointments: 15, revenue: 120000 },
  {
    serviceId: "svc-3",
    name: "Шейно-воротниковая",
    durationMin: 30,
    appointments: 7,
    revenue: 35000,
  },
];

const MOCKUP_REPEAT: RepeatClients = {
  clients: 34,
  repeatClients: 25,
  percent: 74,
};

describe("ServiceRevenue", () => {
  it("renders services in order with sums and repeat clients", () => {
    render(<ServiceRevenue services={MOCKUP_SERVICES} repeatClients={MOCKUP_REPEAT} />);

    const region = screen.getByRole("region", { name: "Доход по услугам" });
    const list = within(region).getByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    const first = items[0]!;
    expect(first.textContent).toContain(`Общий массаж · 90${NBSP}мин`);
    expect(first.textContent).toContain("14 записей");
    expect(first.textContent).toContain(`168${NBSP}000${NBSP}₸`);
    expect(first.querySelector("strong")?.textContent).toBe(`168${NBSP}000${NBSP}₸`);

    expect(items[1]!.textContent).toContain(`Массаж спины · 60${NBSP}мин`);
    expect(items[2]!.textContent).toContain(`Шейно-воротниковая · 30${NBSP}мин`);

    expect(region.textContent).toContain("Повторные клиенты");
    expect(region.textContent).toContain("74%");
  });

  it("shows no-data label when repeatClients.percent is null", () => {
    render(
      <ServiceRevenue
        services={MOCKUP_SERVICES}
        repeatClients={{ clients: 0, repeatClients: 0, percent: null }}
      />,
    );

    const region = screen.getByRole("region", { name: "Доход по услугам" });
    expect(region.textContent).toContain("Повторные клиенты");
    expect(region.textContent).toContain("нет данных");
  });
});

describe("ShareBar", () => {
  it("renders background and clamped fill rect when share is positive", () => {
    const { container } = render(<ShareBar share={71} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");

    const rects = svg?.querySelectorAll("rect");
    expect(rects).toHaveLength(2);
    expect(rects?.[1]?.getAttribute("width")).toBe("71%");
    expect(rects?.[1]?.classList.contains("fill-primary-mid")).toBe(true);
  });

  it.each([0, -5])("renders only the track rect when share is %i", (share) => {
    const { container } = render(<ShareBar share={share} />);
    const rects = container.querySelectorAll("svg rect");
    expect(rects).toHaveLength(1);
  });

  it.each<[number, string]>([
    [140, "100%"],
    [20.6, "21%"],
  ])("clamps and rounds share %s to width %s", (share, expectedWidth) => {
    const { container } = render(<ShareBar share={share} />);
    const rects = container.querySelectorAll("svg rect");
    expect(rects).toHaveLength(2);
    expect(rects[1]?.getAttribute("width")).toBe(expectedWidth);
  });
});
