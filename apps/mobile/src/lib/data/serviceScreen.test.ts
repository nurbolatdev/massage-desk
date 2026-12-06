import { describe, expect, it } from "@jest/globals";

import { DURATION_PRESETS, durationA11y, durationChoices, durationColumns } from "./serviceScreen";

describe("durationChoices", () => {
  it("returns the presets for a preset or no duration", () => {
    expect(durationChoices(60)).toEqual(DURATION_PRESETS);
    expect(durationChoices(null)).toEqual(DURATION_PRESETS);
  });

  it("adds a non-preset duration in ascending order", () => {
    expect(durationChoices(75)).toEqual([30, 45, 60, 75, 90, 120]);
  });
});

describe("durationColumns", () => {
  it("uses 5 columns by default and 3 from 120 % font", () => {
    expect(durationColumns(1)).toBe(5);
    expect(durationColumns(1.2)).toBe(3);
    expect(durationColumns(1.3)).toBe(3);
  });
});

describe("durationA11y", () => {
  it("uses the Russian plural", () => {
    expect(durationA11y(1)).toBe("1 минута");
    expect(durationA11y(45)).toBe("45 минут");
    expect(durationA11y(90)).toBe("90 минут");
  });
});
