// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Funnel } from "@/lib/data/reports";

import { ConversionFunnel } from "./ConversionFunnel";
import { MOCKUP_FUNNEL } from "./testData";

afterEach(cleanup);

function renderFunnel(funnel: Funnel) {
  render(<ConversionFunnel funnel={funnel} />);
  const region = screen.getByRole("region", { name: "От сообщения до записи" });
  return { region, items: within(region).getAllByRole("listitem") };
}

const itemTexts = (item: HTMLElement) => [
  item.children[0]!.textContent,
  item.children[2]!.textContent,
];

describe("ConversionFunnel", () => {
  it("shows the mockup rows, bars and chips", () => {
    const { region, items } = renderFunnel(MOCKUP_FUNNEL);
    expect(items).toHaveLength(4);
    expect(items.map(itemTexts)).toEqual([
      ["Написали", "58"],
      ["Бот предложил время", "нет данных"],
      ["Записались", "36"],
      ["Пришли", "34"],
    ]);
    const svgs = items.map((item) => {
      const found = item.querySelectorAll("svg");
      expect(found).toHaveLength(1);
      const svg = found[0]!;
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("class")).toContain("h-28");
      return svg;
    });
    const bars = svgs.map((svg) => svg.querySelectorAll("rect")[1]);
    expect(bars.map((bar) => bar?.getAttribute("width") ?? null)).toEqual([
      "100%",
      null,
      "62%",
      "59%",
    ]);
    expect(bars.map((bar) => bar?.getAttribute("class") ?? null)).toEqual([
      "fill-stone-light",
      null,
      "fill-primary-mid",
      "fill-primary",
    ]);
    expect(within(region).getByText("Конверсия 62%")).toBeTruthy();
    expect(within(region).getByText("Передано мастеру: 5")).toBeTruthy();
  });

  it("draws the offered-time bar when the server sends it", () => {
    const { items } = renderFunnel({ ...MOCKUP_FUNNEL, offeredTime: 47 });
    expect(itemTexts(items[1]!)).toEqual(["Бот предложил время", "47"]);
    const bar = items[1]!.querySelectorAll("rect")[1];
    expect(bar?.getAttribute("class")).toBe("fill-brand-mid");
    expect(bar?.getAttribute("width")).toBe("81%");
  });

  it("shows zeros and empty tracks when nobody wrote", () => {
    const { region, items } = renderFunnel({
      wrote: 0,
      offeredTime: null,
      booked: 0,
      came: 0,
      conversionPercent: null,
      handedToMaster: 0,
    });
    expect(items.map((item) => item.children[2]!.textContent)).toEqual([
      "0",
      "нет данных",
      "0",
      "0",
    ]);
    for (const item of items) {
      expect(item.querySelectorAll("rect")).toHaveLength(1);
    }
    expect(within(region).getByText("Конверсия: нет данных")).toBeTruthy();
    expect(within(region).getByText("Передано мастеру: 0")).toBeTruthy();
  });
});
