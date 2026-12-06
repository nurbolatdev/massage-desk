import { describe, expect, it, jest } from "@jest/globals";

import { createApi } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { NBSP } from "@/lib/format";

import type { Service } from "./services";
import {
  createService,
  formatAmount,
  formatPrice,
  serviceLine,
  updateService,
  upsertService,
} from "./services";

const nb = (text: string) => text.replaceAll(" ", NBSP);

const massage: Service = {
  id: "s1",
  name: "Массаж спины",
  durationMin: 60,
  price: 8000,
  active: true,
  sortOrder: 1,
};

function apiWith(status: number, body: unknown) {
  const fetch = jest.fn<(input: Request) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );
  const api = createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: jest.fn(),
    fetch,
  });
  return { api, fetch };
}

describe("formatAmount", () => {
  it.each([
    [8000, "8 000"],
    [12000, "12 000"],
    [500, "500"],
    [0, "0"],
    [1500.5, "1 500,5"],
    [1234567, "1 234 567"],
    [9999999999.99, "9 999 999 999,99"],
    [8000.004, "8 000"],
  ])("formats %s", (price, text) => {
    expect(formatAmount(price)).toBe(nb(text));
  });

  it.each([NaN, Infinity, -Infinity])("returns a dash for %s", (price) => {
    expect(formatAmount(price)).toBe("—");
  });
});

describe("formatPrice", () => {
  it("adds a non-breaking space and the tenge sign", () => {
    expect(formatPrice(8000)).toBe(`8${NBSP}000${NBSP}₸`);
    expect(formatPrice(0)).toBe(`0${NBSP}₸`);
  });
});

describe("serviceLine", () => {
  it("joins duration and price", () => {
    expect(serviceLine({ durationMin: 60, price: 8000 })).toBe(`60${NBSP}мин · 8${NBSP}000${NBSP}₸`);
  });
});

describe("upsertService", () => {
  const other: Service = { ...massage, id: "s2", name: "Шея", sortOrder: 2 };

  it("keeps an unloaded list unloaded", () => {
    expect(upsertService(undefined, massage)).toBeUndefined();
  });

  it("appends a new service last", () => {
    expect(upsertService([other], massage)).toEqual([other, massage]);
  });

  it("replaces an existing service in place", () => {
    const changed = { ...massage, price: 9000 };
    expect(upsertService([massage, other], changed)).toEqual([changed, other]);
  });
});

describe("createService", () => {
  it("posts the body and returns the saved service", async () => {
    const { api, fetch } = apiWith(201, massage);
    const body = { name: "Массаж спины", durationMin: 60, price: 8000 };
    const saved = await createService(api, body);
    const request = fetch.mock.calls[0]?.[0];
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe("https://api.test/services");
    expect(await request?.json()).toEqual(body);
    expect(saved).toEqual(massage);
  });
});

describe("updateService", () => {
  it("patches the service by id", async () => {
    const { api, fetch } = apiWith(200, { ...massage, active: false });
    const saved = await updateService(api, "s1", { active: false });
    const request = fetch.mock.calls[0]?.[0];
    expect(request?.method).toBe("PATCH");
    expect(request?.url).toBe("https://api.test/services/s1");
    expect(await request?.json()).toEqual({ active: false });
    expect(saved.active).toBe(false);
  });

  it("throws an ApiError with the code on 404", async () => {
    const { api } = apiWith(404, { code: "SERVICE_NOT_FOUND", title: "Not found", status: 404 });
    const error = await updateService(api, "gone", { active: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("SERVICE_NOT_FOUND");
  });
});
