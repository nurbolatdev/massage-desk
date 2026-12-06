import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";
import { NBSP } from "@/lib/format";

import {
  checkDraft,
  createBody,
  draftFrom,
  DURATION_INVALID,
  isEmptyBody,
  NAME_EMPTY,
  NAME_TOO_LONG,
  PRICE_INVALID,
  savedText,
  serviceSaveErrorKind,
  serviceSaveErrorText,
  updateBody,
  type ServiceDraft,
} from "./serviceForm";
import type { Service } from "./services";

const service: Service = {
  id: "s1",
  name: "Классический массаж",
  durationMin: 60,
  price: 8000,
  active: true,
  sortOrder: 1,
};

function draft(patch: Partial<ServiceDraft> = {}): ServiceDraft {
  return { name: "Массаж", duration: "60", price: "8000", ...patch };
}

describe("draftFrom", () => {
  it("is empty without a service", () => {
    expect(draftFrom(null)).toEqual({ name: "", duration: "", price: "" });
  });

  it("formats the price and it checks back to the same number", () => {
    const d = draftFrom(service);
    expect(d).toEqual({ name: service.name, duration: "60", price: `8${NBSP}000` });
    expect(checkDraft(d).values?.price).toBe(8000);
  });
});

describe("checkDraft name", () => {
  it("rejects empty and spaces", () => {
    expect(checkDraft(draft({ name: "" })).problems.name).toBe(NAME_EMPTY);
    expect(checkDraft(draft({ name: "   " })).problems.name).toBe(NAME_EMPTY);
  });

  it("accepts 100 and rejects 101 characters", () => {
    expect(checkDraft(draft({ name: "а".repeat(100) })).problems.name).toBeUndefined();
    expect(checkDraft(draft({ name: "а".repeat(101) })).problems.name).toBe(NAME_TOO_LONG);
  });

  it("trims the name", () => {
    expect(checkDraft(draft({ name: "  Массаж  " })).values?.name).toBe("Массаж");
  });
});

describe("checkDraft duration", () => {
  it.each(["4", "481", "60.5", "abc", ""])("rejects %j", (duration) => {
    expect(checkDraft(draft({ duration })).problems.duration).toBe(DURATION_INVALID);
  });

  it.each([
    ["5", 5],
    ["480", 480],
    [" 60 ", 60],
  ])("accepts %j", (duration, expected) => {
    expect(checkDraft(draft({ duration })).values?.durationMin).toBe(expected);
  });
});

describe("checkDraft price", () => {
  it.each([
    ["8000", 8000],
    ["8 000", 8000],
    [`8${NBSP}000`, 8000],
    ["8000,5", 8000.5],
    ["8000.55", 8000.55],
  ])("accepts %j", (price, expected) => {
    expect(checkDraft(draft({ price })).values?.price).toBe(expected);
  });

  it.each(["8000.555", "12345678901", "-1", ""])("rejects %j", (price) => {
    expect(checkDraft(draft({ price })).problems.price).toBe(PRICE_INVALID);
  });

  it("reports several problems at once", () => {
    const result = checkDraft({ name: "", duration: "1", price: "x" });
    expect(result.values).toBeNull();
    expect(Object.keys(result.problems)).toEqual(["name", "duration", "price"]);
  });
});

describe("request bodies", () => {
  const values = { name: service.name, durationMin: 60, price: 8000 };

  it("createBody copies the values", () => {
    expect(createBody({ name: "Спина", durationMin: 30, price: 4000 })).toEqual({
      name: "Спина",
      durationMin: 30,
      price: 4000,
    });
  });

  it("is empty when nothing changed", () => {
    expect(isEmptyBody(updateBody(service, values))).toBe(true);
  });

  it("holds only the changed price", () => {
    expect(updateBody(service, { ...values, price: 9000 })).toEqual({ price: 9000 });
  });

  it("hides and restores through active", () => {
    expect(updateBody(service, values, false)).toEqual({ active: false });
    expect(updateBody({ ...service, active: false }, values, true)).toEqual({ active: true });
  });

  it("omits an unchanged active", () => {
    expect(updateBody(service, values, true)).toEqual({});
  });
});

describe("savedText", () => {
  it("covers the three outcomes", () => {
    expect(savedText("saved", "Массаж")).toBe("Сохранено: «Массаж».");
    expect(savedText("hidden", "Массаж")).toBe("Услуга «Массаж» скрыта — бот её не предлагает.");
    expect(savedText("shown", "Массаж")).toBe("Услуга «Массаж» снова доступна для записи.");
  });
});

describe("save errors", () => {
  const network = new ApiError("network");
  const invalid = new ApiError("problem", { status: 400, code: "INVALID_REQUEST" });
  const missing = new ApiError("problem", { status: 404, code: "SERVICE_NOT_FOUND" });
  const server = new ApiError("server", { status: 500 });

  it("sorts errors into kinds", () => {
    expect(serviceSaveErrorKind(network)).toBe("offline");
    expect(serviceSaveErrorKind(invalid)).toBe("invalid");
    expect(serviceSaveErrorKind(missing)).toBe("notFound");
    expect(serviceSaveErrorKind(server)).toBe("failed");
    expect(serviceSaveErrorKind(new Error("x"))).toBe("failed");
  });

  it("gives a text per kind", () => {
    expect(serviceSaveErrorText("offline", network)).toContain("Нет связи");
    expect(serviceSaveErrorText("invalid", invalid)).toContain("Сервер не принял");
    expect(serviceSaveErrorText("notFound", missing)).toBe(
      "Эта услуга не найдена. Вернитесь к списку — он обновится.",
    );
    expect(serviceSaveErrorText("failed", server)).toContain("Код: 500");
    expect(serviceSaveErrorText("failed", new Error("x"))).toBe(
      "Услуга не сохранена. Попробуйте ещё раз через минуту.",
    );
  });
});
