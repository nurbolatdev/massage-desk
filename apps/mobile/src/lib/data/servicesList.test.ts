import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";

import type { Service } from "./services";
import { serviceRowLabel, servicesListState, servicesSummary, SERVICES_LOAD_ERROR_TEXT } from "./servicesList";
import { FORBIDDEN_TEXT } from "./todayState";

const service = (id: string, active: boolean): Service => ({
  id,
  name: "Массаж спины",
  durationMin: 60,
  price: 8000,
  active,
  sortOrder: 1,
});
const many = (active: number, hidden = 0): Service[] => [
  ...Array.from({ length: active }, (_, i) => service(`a${i}`, true)),
  ...Array.from({ length: hidden }, (_, i) => service(`h${i}`, false)),
];

describe("serviceRowLabel", () => {
  it("reads name and line for an active service", () => {
    expect(serviceRowLabel(service("s1", true))).toBe("Массаж спины, 60 мин · 8 000 ₸");
  });

  it("adds the hidden note for a hidden service", () => {
    expect(serviceRowLabel(service("s1", false))).toBe(
      "Массаж спины, 60 мин · 8 000 ₸, скрыта — бот не предлагает",
    );
  });
});

describe("servicesSummary", () => {
  it("has no line without data", () => {
    expect(servicesSummary(undefined)).toBeUndefined();
  });

  it("says there are no services", () => {
    expect(servicesSummary([])).toBe("Услуг пока нет");
  });

  it("says all are hidden", () => {
    expect(servicesSummary(many(0, 2))).toBe("Все услуги скрыты");
  });

  it.each([
    [1, "1 услуга включена"],
    [2, "2 услуги включены"],
    [5, "5 услуг включено"],
    [11, "11 услуг включено"],
    [21, "21 услуга включена"],
    [22, "22 услуги включены"],
  ])("counts %i active services, hidden ones ignored", (n, text) => {
    expect(servicesSummary(many(n, 2))).toBe(text);
  });
});

describe("servicesListState", () => {
  const base = { online: true, hasData: false, error: null, appointmentsError: null };

  it("uses the services text for a load error", () => {
    const state = servicesListState({ ...base, error: new Error("boom") });
    expect(state.view).toBe("error");
    expect(state.errorText).toBe(SERVICES_LOAD_ERROR_TEXT);
    expect(state.canRetry).toBe(true);
  });

  it("keeps the forbidden text and no retry", () => {
    const error = new ApiError("forbidden", { status: 403 });
    const state = servicesListState({ ...base, error });
    expect(state.errorText).toBe(FORBIDDEN_TEXT);
    expect(state.canRetry).toBe(false);
  });

  it("passes loading, offlineEmpty and list through", () => {
    expect(servicesListState(base).view).toBe("loading");
    expect(servicesListState({ ...base, online: false }).view).toBe("offlineEmpty");
    expect(servicesListState({ ...base, hasData: true }).view).toBe("list");
  });
});
