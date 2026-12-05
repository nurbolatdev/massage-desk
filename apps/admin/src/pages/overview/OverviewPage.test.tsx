// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import {
  EMPTY_PERIOD_TEXT,
  EMPTY_PERIOD_TITLE,
  OVERVIEW_TITLE,
  STATS_LOAD_FAILED,
  STATS_OFFLINE_TEXT,
  STATS_OFFLINE_TITLE,
} from "@/lib/data/dashboard";
import { NO_DATA, type ActivityStats, type OverviewStats } from "@/lib/data/stats";
import { NBSP } from "@/lib/format";

import { OverviewPage } from "./OverviewPage";
import { MOCKUP_ACTIVITY, MOCKUP_OVERVIEW, dateRange } from "./testData";

const respond = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const download = vi.hoisted(() => vi.fn<(fileName: string, text: string) => void>());

vi.mock("@/lib/csv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/csv")>()),
  downloadCsv: download,
}));

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => respond(r),
  }),
  unwrap,
}));

vi.mock("recharts", async (importOriginal) =>
  (await import("./testData")).withFixedChartSize(await importOriginal<typeof import("recharts")>()),
);

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function monthDays(): OverviewStats["days"] {
  return dateRange("2026-11-01", "2026-11-30").map((day) => ({ day, bot: 1, manual: 0 }));
}

function overviewFixture(over: Partial<OverviewStats> = {}): OverviewStats {
  return { ...MOCKUP_OVERVIEW, ...over };
}

function activityFixture(over: Partial<ActivityStats> = {}): ActivityStats {
  return { ...MOCKUP_ACTIVITY, ...over };
}

function routeStats(handlers: {
  overview?: (request: Request) => Response | Promise<Response>;
  activity?: (request: Request) => Response | Promise<Response>;
} = {}) {
  respond.mockImplementation(async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/stats/overview") {
      return handlers.overview ? handlers.overview(request) : jsonResponse(overviewFixture());
    }
    if (pathname === "/stats/activity") {
      return handlers.activity ? handlers.activity(request) : jsonResponse(activityFixture());
    }
    throw new Error(`Unexpected request: ${request.url}`);
  });
}

function routeMonth() {
  routeStats({
    overview: (request) => {
      const period = new URL(request.url).searchParams.get("period");
      if (period === "month") {
        return jsonResponse(
          overviewFixture({
            period: "month",
            from: "2026-11-01",
            to: "2026-11-30",
            previousFrom: "2026-10-01",
            previousTo: "2026-10-31",
            days: monthDays(),
          }),
        );
      }
      return jsonResponse(overviewFixture());
    },
    activity: (request) => {
      const period = new URL(request.url).searchParams.get("period");
      return jsonResponse(
        activityFixture({
          period: period === "month" ? "month" : "week",
          firstResponse:
            period === "month"
              ? { medianSeconds: 95, previousMedianSeconds: 20 }
              : { medianSeconds: 14, previousMedianSeconds: 20 },
        }),
      );
    },
  });
}

function renderOverview() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <OverviewPage />
    </QueryClientProvider>,
  );
}

function requestUrls(): string[] {
  return respond.mock.calls.map(([request]) => request.url);
}

beforeEach(() => {
  respond.mockReset();
  download.mockReset();
});

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe("OverviewPage", () => {
  it("renders the header, period line, switch and five mockup KPIs when ready", async () => {
    routeStats();
    const { container } = renderOverview();

    expect(screen.getByRole("heading", { level: 1, name: OVERVIEW_TITLE })).not.toBeNull();
    expect(
      await screen.findByText("26 октября – 1 ноября 2026 · сравнение с прошлой неделей"),
    ).not.toBeNull();

    const labels = Array.from(container.querySelectorAll("dt"), (el) => el.textContent);
    expect(labels).toEqual(["Записей", "Доход", "Записал бот", "Первый ответ", "Не пришли"]);

    const definitions = screen.getAllByRole("definition").map((el) => el.textContent);
    expect(definitions).toEqual([
      "36",
      "+5 к прошлой неделе",
      `323${NBSP}000 ₸`,
      "+12%",
      "83%",
      "цель ≥ 70% — выполнено",
      `14${NBSP}сек`,
      `цель < 1${NBSP}мин — выполнено`,
      "2",
      "6% записей",
    ]);

    expect(screen.getByRole("button", { name: "Неделя" }).getAttribute("aria-pressed")).toBe("true");
    expect(requestUrls()).toEqual([
      "https://api.test/stats/overview?period=week",
      "https://api.test/stats/activity?period=week",
    ]);
    const csv = screen.getByRole("button", { name: "Скачать CSV" });
    expect(csv.textContent).toBe("CSV");
    expect((csv as HTMLButtonElement).disabled).toBe(false);
    expect(csv.classList.contains("invisible")).toBe(false);
    expect(csv.querySelectorAll("svg")).toHaveLength(1);
    expect(csv.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(
      screen.getByRole("group", { name: "Период" }).compareDocumentPosition(csv) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const kpiList = container.querySelector("dl");
    const bookingsRegion = screen.getByRole("region", { name: "Записи по дням" });
    const servicesRegion = screen.getByRole("region", { name: "Доход по услугам" });
    expect(kpiList).not.toBeNull();
    expect(
      kpiList!.compareDocumentPosition(bookingsRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      kpiList!.compareDocumentPosition(servicesRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(servicesRegion).getByText("Повторные клиенты")).not.toBeNull();
    expect(within(servicesRegion).getByText("74%")).not.toBeNull();

    const table = within(bookingsRegion).getByRole("table", { name: "Записи по дням" });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(7);

    const heatRegion = screen.getByRole("region", { name: "Загруженность по часам" });
    const funnelRegion = screen.getByRole("region", { name: "От сообщения до записи" });
    expect(
      servicesRegion.compareDocumentPosition(heatRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      servicesRegion.compareDocumentPosition(funnelRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("Конверсия 62%")).not.toBeNull();
    expect(screen.getByText("Передано мастеру: 5")).not.toBeNull();
    expect(screen.getByText("Пик — 10:00–12:00 и 17:00–18:00.")).not.toBeNull();
    const heatTable = within(heatRegion).getByRole("table", { name: "Загруженность по часам" });
    expect(heatTable.querySelectorAll("tbody tr")).toHaveLength(7);
  });

  it("shows the busy skeleton before responses resolve", () => {
    respond.mockReturnValue(new Promise<Response>(() => {}));
    const { container } = renderOverview();

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getAllByText("Загрузка…")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Скачать CSV" })).toBeNull();
    const reserved = container.querySelector('button[aria-hidden="true"]');
    expect(reserved?.textContent).toBe("CSV");
    expect(reserved?.getAttribute("tabindex")).toBe("-1");
    expect(reserved?.classList.contains("invisible")).toBe(true);
    expect((reserved as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(reserved?.getAttribute("aria-hidden")).toBe("true");
    const rows = container.querySelectorAll('[aria-hidden="true"].cols-chart');
    expect(rows).toHaveLength(2);
    for (const row of Array.from(rows)) expect(row.children).toHaveLength(2);
    expect(screen.queryByRole("region", { name: "Записи по дням" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Загруженность по часам" })).toBeNull();
  });

  it("shows no-data funnel and empty heatmap when nobody wrote", async () => {
    routeStats({
      activity: () =>
        jsonResponse(
          activityFixture({
            busyHours: [],
            funnel: {
              wrote: 0,
              offeredTime: null,
              booked: 0,
              came: 0,
              conversionPercent: null,
              handedToMaster: 0,
            },
          }),
        ),
    });
    renderOverview();

    expect(await screen.findByText("Записей")).not.toBeNull();
    expect(screen.getByText("Пик — нет данных.")).not.toBeNull();
    expect(screen.getByText("Конверсия: нет данных")).not.toBeNull();
  });

  it("switches to month and updates aria-pressed", async () => {
    routeMonth();
    renderOverview();

    await screen.findByText("26 октября – 1 ноября 2026 · сравнение с прошлой неделей");
    fireEvent.click(screen.getByRole("button", { name: "Месяц" }));

    expect(screen.getByRole("button", { name: "Месяц" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Неделя" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    await waitFor(() => {
      expect(requestUrls()).toContain("https://api.test/stats/overview?period=month");
    });
    expect(
      await screen.findByText("1 – 30 ноября 2026 · сравнение с прошлым месяцем"),
    ).not.toBeNull();
    expect(requestUrls()).toContain("https://api.test/stats/activity?period=month");
    expect(
      screen.getAllByRole("definition").map((el) => el.textContent),
    ).toContain(`2${NBSP}мин`);
    expect(screen.getByRole("region", { name: "Записи по неделям" })).not.toBeNull();
  });

  it("downloads the CSV of the loaded period without a new request", async () => {
    routeStats();
    renderOverview();
    await screen.findByText("Записей");

    const calls = respond.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Скачать CSV" }));

    expect(download).toHaveBeenCalledTimes(1);
    const [fileName, text] = download.mock.calls[0] ?? ["", ""];
    expect(fileName).toBe("massage-desk-overview-2026-10-26-2026-11-01.csv");
    expect(text.startsWith("﻿Обзор\r\n")).toBe(true);
    expect(text).toContain("\r\nЗаписей;36;31\r\n");
    expect(text).toContain("\r\nПонедельник;1;3;3;2;0;1;2;2;3;2\r\n");
    expect(respond.mock.calls.length).toBe(calls);
  });

  it("exports the selected month", async () => {
    routeMonth();
    renderOverview();

    await screen.findByText("26 октября – 1 ноября 2026 · сравнение с прошлой неделей");
    fireEvent.click(screen.getByRole("button", { name: "Месяц" }));
    await screen.findByText("1 – 30 ноября 2026 · сравнение с прошлым месяцем");
    fireEvent.click(screen.getByRole("button", { name: "Скачать CSV" }));

    expect(download).toHaveBeenCalledTimes(1);
    const [fileName, text] = download.mock.calls[0] ?? ["", ""];
    expect(fileName).toBe("massage-desk-overview-2026-11-01-2026-11-30.csv");
    expect(text.match(/^\d\d\.11\.2026;/gm)).toHaveLength(30);
  });

  it("handles an empty period, steps to the previous week and returns to the current week", async () => {
    const emptyCurrent = overviewFixture({
      current: {
        appointments: 0,
        botAppointments: 0,
        manualAppointments: 0,
        botPercent: null,
        noShows: 0,
        noShowPercent: null,
        visits: 0,
        revenue: 0,
      },
    });
    const previousWeek = overviewFixture({
      from: "2026-10-19",
      to: "2026-10-25",
      previousFrom: "2026-10-12",
      previousTo: "2026-10-18",
    });
    routeStats({
      overview: (request) => {
        const date = new URL(request.url).searchParams.get("date");
        return jsonResponse(date === "2026-10-19" ? previousWeek : emptyCurrent);
      },
    });
    const { container } = renderOverview();

    expect(await screen.findByText(EMPTY_PERIOD_TITLE)).not.toBeNull();
    expect(screen.getByText(EMPTY_PERIOD_TEXT)).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Скачать CSV" })).toBeNull();
    const reservedBtn = container.querySelector('button[aria-hidden="true"]');
    expect(reservedBtn?.classList.contains("invisible")).toBe(true);
    expect((reservedBtn as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(reservedBtn?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("region", { name: "Записи по дням" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Доход по услугам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Загруженность по часам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "От сообщения до записи" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Прошлая неделя" }));

    await waitFor(() => {
      expect(requestUrls()).toContain(
        "https://api.test/stats/overview?period=week&date=2026-10-19",
      );
      expect(requestUrls()).toContain(
        "https://api.test/stats/activity?period=week&date=2026-10-19",
      );
    });
    expect(
      await screen.findByText("19 – 25 октября 2026 · сравнение с прошлой неделей"),
    ).not.toBeNull();

    const callsBeforeReset = respond.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Неделя" }));

    await waitFor(() => {
      const nextOverview = respond.mock.calls
        .slice(callsBeforeReset)
        .map(([request]) => request.url)
        .find((url) => url.includes("/stats/overview"));
      expect(nextOverview).toBe("https://api.test/stats/overview?period=week");
    });
  });

  it("shows no-data text when median first response time is null", async () => {
    routeStats({
      activity: () =>
        jsonResponse(
          activityFixture({
            firstResponse: { medianSeconds: null, previousMedianSeconds: null },
          }),
        ),
    });
    renderOverview();

    const label = await screen.findByText("Первый ответ");
    const card = label.closest("div");
    if (!card) throw new Error("first response card is missing");

    expect(within(card).getAllByRole("definition").map((el) => el.textContent)).toEqual([
      NO_DATA,
      `цель < 1${NBSP}мин`,
    ]);
  });

  it("shows an error state on 503 and recovers after retry", async () => {
    let overviewAttempts = 0;
    routeStats({
      overview: () => {
        overviewAttempts += 1;
        if (overviewAttempts === 1) {
          return jsonResponse({ message: "unavailable" }, 503);
        }
        return jsonResponse(overviewFixture());
      },
    });
    const { container } = renderOverview();

    expect(await screen.findByText(STATS_LOAD_FAILED)).not.toBeNull();
    expect(screen.getByText("Сервер ответил с ошибкой. Код: 503.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Скачать CSV" })).toBeNull();
    const reservedBtn = container.querySelector('button[aria-hidden="true"]');
    expect(reservedBtn?.classList.contains("invisible")).toBe(true);
    expect((reservedBtn as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(reservedBtn?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("region", { name: "Записи по дням" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Доход по услугам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Загруженность по часам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "От сообщения до записи" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Записей")).not.toBeNull();
    expect(screen.queryByText(STATS_LOAD_FAILED)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("shows the error state when only the activity request fails and recovers after retry", async () => {
    let activityAttempts = 0;
    routeStats({
      activity: () => {
        activityAttempts += 1;
        if (activityAttempts === 1) {
          return jsonResponse({ message: "unavailable" }, 503);
        }
        return jsonResponse(activityFixture());
      },
    });
    const { container } = renderOverview();

    expect(await screen.findByText(STATS_LOAD_FAILED)).not.toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Записей")).not.toBeNull();
    expect(container.querySelectorAll("dt")).toHaveLength(5);
    expect(screen.queryByText(STATS_LOAD_FAILED)).toBeNull();
  });

  it("moves focus to the heading after stepping to the previous period", async () => {
    routeStats({
      overview: (request) =>
        new URL(request.url).searchParams.get("date") === null
          ? jsonResponse(
              overviewFixture({
                current: {
                  appointments: 0,
                  botAppointments: 0,
                  manualAppointments: 0,
                  botPercent: null,
                  noShows: 0,
                  noShowPercent: null,
                  visits: 0,
                  revenue: 0,
                },
              }),
            )
          : jsonResponse(overviewFixture()),
    });
    renderOverview();

    fireEvent.click(await screen.findByRole("button", { name: "Прошлая неделя" }));

    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("keeps focus on the pressed period button", async () => {
    routeStats();
    renderOverview();
    await screen.findByText("Записей");

    const month = screen.getByRole("button", { name: "Месяц" });
    month.focus();
    fireEvent.click(month);

    expect(document.activeElement).toBe(month);
  });

  it("shows the offline state without sending requests", () => {
    onlineManager.setOnline(false);
    const { container } = renderOverview();

    expect(screen.getByText(STATS_OFFLINE_TITLE)).not.toBeNull();
    expect(screen.getByText(STATS_OFFLINE_TEXT)).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Скачать CSV" })).toBeNull();
    const reservedBtn = container.querySelector('button[aria-hidden="true"]');
    expect(reservedBtn?.classList.contains("invisible")).toBe(true);
    expect((reservedBtn as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(reservedBtn?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("region", { name: "Записи по дням" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Доход по услугам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Загруженность по часам" })).toBeNull();
    expect(screen.queryByRole("region", { name: "От сообщения до записи" })).toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });
});
