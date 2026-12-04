// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { RepeatClients } from "@/lib/data/reports";
import { NBSP } from "@/lib/format";

import { ServiceRevenue } from "./ServiceRevenue";
import { ShareBar } from "./ShareBar";
import { MOCKUP_SERVICES } from "./testData";

afterEach(cleanup);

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

  it("defaults to the small size and the primary-mid tone", () => {
    const { container } = render(<ShareBar share={50} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("h-12");
    const rects = container.querySelectorAll("svg rect");
    expect(rects[0]?.getAttribute("rx")).toBe("6");
    expect(rects[1]?.getAttribute("rx")).toBe("6");
    expect(rects[1]?.classList.contains("fill-primary-mid")).toBe(true);
  });

  it("uses the tall bar and larger radius for size l", () => {
    const { container } = render(<ShareBar share={50} size="l" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("h-28");
    const rects = container.querySelectorAll("svg rect");
    expect(rects[0]?.getAttribute("rx")).toBe("8");
    expect(rects[1]?.getAttribute("rx")).toBe("8");
  });

  it("paints the bar in the given tone", () => {
    const { container } = render(<ShareBar share={81} tone="brand-mid" />);
    const rects = container.querySelectorAll("svg rect");
    expect(rects[1]?.classList.contains("fill-brand-mid")).toBe(true);
    expect(rects[1]?.getAttribute("width")).toBe("81%");
  });

  it("renders only the track for size l with share 0", () => {
    const { container } = render(<ShareBar share={0} size="l" />);
    expect(container.querySelectorAll("svg rect")).toHaveLength(1);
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
