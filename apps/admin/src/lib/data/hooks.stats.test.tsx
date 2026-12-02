// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

import { useActivityStats, useOverviewStats } from "./hooks";
import { queryKeys } from "./queryKeys";
import type { ActivityStats, OverviewStats } from "./stats";

const respond = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => respond(r),
  }),
  unwrap,
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function problem(body: unknown, status = 400): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

const overviewFixture: OverviewStats = {
  period: "week",
  from: "2026-10-26",
  to: "2026-11-01",
  previousFrom: "2026-10-19",
  previousTo: "2026-10-25",
  timeZone: "Asia/Tashkent",
  current: {
    appointments: 36,
    botAppointments: 30,
    manualAppointments: 6,
    botPercent: 83,
    noShows: 2,
    noShowPercent: 6,
    visits: 34,
    revenue: 323000,
  },
  previous: {
    appointments: 31,
    botAppointments: 25,
    manualAppointments: 6,
    botPercent: 81,
    noShows: 1,
    noShowPercent: 3,
    visits: 30,
    revenue: 288400,
  },
  days: [{ day: "2026-10-26", bot: 4, manual: 1 }],
  services: [
    {
      serviceId: "s1",
      name: "Массаж спины",
      durationMin: 60,
      appointments: 20,
      revenue: 160000,
    },
  ],
  repeatClients: {
    clients: 28,
    repeatClients: 19,
    percent: 68,
  },
};

const activityFixture: ActivityStats = {
  period: "quarter",
  from: "2026-10-01",
  to: "2026-12-31",
  previousFrom: "2026-07-01",
  previousTo: "2026-09-30",
  timeZone: "Asia/Tashkent",
  firstResponse: {
    medianSeconds: 14,
    previousMedianSeconds: 20,
  },
  busyHours: [{ weekday: 1, appointments: Array.from({ length: 24 }, () => 0) }],
  funnel: {
    wrote: 40,
    offeredTime: null,
    booked: 30,
    came: 28,
    handedToMaster: 5,
    conversionPercent: 75,
  },
};

beforeEach(() => {
  respond.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("useOverviewStats", () => {
  it("loads GET /stats/overview for the current period when date is omitted", async () => {
    respond.mockResolvedValueOnce(json(overviewFixture));
    const { result } = renderHook(() => useOverviewStats("week"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(overviewFixture);
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond.mock.calls[0]?.[0].url).toBe("https://api.test/stats/overview?period=week");
  });

  it("passes date in the query when given", async () => {
    const monthStats: OverviewStats = { ...overviewFixture, period: "month" };
    respond.mockResolvedValueOnce(json(monthStats));
    const { result } = renderHook(() => useOverviewStats("month", "2026-10-19"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(monthStats);
    expect(respond.mock.calls[0]?.[0].url).toBe(
      "https://api.test/stats/overview?period=month&date=2026-10-19",
    );
  });

  it("marks isError true on a 400 problem response", async () => {
    respond.mockResolvedValueOnce(
      problem({
        code: "INVALID_REQUEST",
        status: 400,
        title: "Bad Request",
        detail: "invalid date",
        instance: "/stats/overview",
      }),
    );
    const { result } = renderHook(() => useOverviewStats("week", "bad"), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(result.current.error).toMatchObject({
      kind: "problem",
      status: 400,
      code: "INVALID_REQUEST",
    });
  });
});

describe("useActivityStats", () => {
  it("loads GET /stats/activity for the period without date", async () => {
    respond.mockResolvedValueOnce(json(activityFixture));
    const { result } = renderHook(() => useActivityStats("quarter"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(activityFixture);
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond.mock.calls[0]?.[0].url).toBe("https://api.test/stats/activity?period=quarter");
  });

  it("passes date in GET /stats/activity when given", async () => {
    respond.mockResolvedValueOnce(json(activityFixture));
    const { result } = renderHook(() => useActivityStats("quarter", "2026-07-01"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(respond.mock.calls[0]?.[0].url).toBe(
      "https://api.test/stats/activity?period=quarter&date=2026-07-01",
    );
  });
});

describe("queryKeys.stats", () => {
  it("uses 'today' when date is undefined and keeps explicit dates distinct", () => {
    expect(queryKeys.stats.all).toEqual(["stats"]);
    expect(queryKeys.stats.overview("week")).toEqual(["stats", "overview", "week", "today"]);
    expect(queryKeys.stats.overview("month", "2026-10-19")).toEqual([
      "stats",
      "overview",
      "month",
      "2026-10-19",
    ]);
    expect(queryKeys.stats.activity("quarter")).toEqual(["stats", "activity", "quarter", "today"]);
    expect(queryKeys.stats.activity("quarter", "2026-07-01")).toEqual([
      "stats",
      "activity",
      "quarter",
      "2026-07-01",
    ]);
  });
});
