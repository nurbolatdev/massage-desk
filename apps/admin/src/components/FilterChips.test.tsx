// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FilterChips } from "@/components/FilterChips";

afterEach(cleanup);

const options = [
  { value: "all", label: "Все" },
  { value: "waiting", label: "Нужна помощь" },
] as const;

describe("FilterChips", () => {
  it("presses only the selected chip inside the labelled group", () => {
    render(<FilterChips label="Фильтр" options={options} value="waiting" onChange={vi.fn()} />);

    expect(screen.getByRole("group", { name: "Фильтр" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Все" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Нужна помощь" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("reports the value of the clicked chip", () => {
    const onChange = vi.fn();
    render(<FilterChips label="Фильтр" options={options} value="all" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Нужна помощь" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith("waiting");
  });
});
