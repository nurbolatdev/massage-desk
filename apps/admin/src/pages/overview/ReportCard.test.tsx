// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReportCard, ReportsSkeleton } from "./ReportCard";

afterEach(cleanup);

describe("ReportCard", () => {
  it("is a region named by its title with an h2", () => {
    render(
      <ReportCard title="Записи по дням">
        <p>содержимое</p>
      </ReportCard>,
    );
    const region = screen.getByRole("region", { name: "Записи по дням" });
    expect(region).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Записи по дням");
  });

  it("renders the aside content in the card", () => {
    render(
      <ReportCard title="Записи по дням" aside={<span>легенда</span>}>
        <p>содержимое</p>
      </ReportCard>,
    );
    const region = screen.getByRole("region", { name: "Записи по дням" });
    expect(region.textContent).toContain("легенда");
    expect(region.textContent).toContain("содержимое");
  });
});

describe("ReportsSkeleton", () => {
  it("is hidden from assistive tech, has two rows of two frames and no text", () => {
    const { container } = render(<ReportsSkeleton />);
    expect(container.children).toHaveLength(2);
    for (const row of Array.from(container.children)) {
      expect(row.getAttribute("aria-hidden")).toBe("true");
      expect(row.classList.contains("cols-chart")).toBe(true);
      expect(row.children).toHaveLength(2);
      expect(row.textContent).toBe("");
    }
  });
});
