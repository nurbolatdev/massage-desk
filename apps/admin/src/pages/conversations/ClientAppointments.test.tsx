// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import {
  APPOINTMENTS_LOAD_FAILED,
  APPOINTMENTS_NONE,
  APPOINTMENTS_NO_UPCOMING,
  APPOINTMENTS_OFFLINE,
  type HistoryItem,
} from "@/lib/data/clientVisits";
import { queryKeys } from "@/lib/data/queryKeys";

import { ClientAppointments } from "./ClientAppointments";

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

function appointment(
  id: string,
  day: string,
  status: HistoryItem["status"] = "confirmed",
): Partial<HistoryItem> {
  return {
    id,
    start: `${day}T09:00:00+05:00`,
    end: `${day}T10:00:00+05:00`,
    serviceName: `Услуга ${id}`,
    status,
  };
}

const reply = (items: Partial<HistoryItem>[]) => async () => Response.json(items);
const failure = () => Response.json({ title: "error" }, { status: 500 });

function renderBlock() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ClientAppointments clientId="c1" today="2026-11-02" />
    </QueryClientProvider>,
  );
  return client;
}

const rows = () => screen.queryAllByRole("listitem").map((row) => row.textContent);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-02T09:30:00+05:00"));
  respond.mockReset();
  respond.mockImplementation(reply([]));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe("ClientAppointments", () => {
  it("shows a loading bar under the title", () => {
    respond.mockImplementation(() => new Promise<Response>(() => {}));
    renderBlock();
    expect(screen.getByRole("region", { name: "Записи клиента" })).not.toBeNull();
    expect(document.querySelector('[aria-busy="true"]')?.textContent).toBe("Загрузка…");
  });

  it("takes a limited height and scrolls from the keyboard", () => {
    renderBlock();
    const block = screen.getByRole("region", { name: "Записи клиента" });
    expect(block.classList).toContain("max-h-1/4");
    expect(block.classList).toContain("shrink-0");
    expect(block.classList).toContain("overflow-y-auto");
    expect(block.tabIndex).toBe(0);
  });

  it("reports a failure and loads on retry", async () => {
    respond.mockImplementationOnce(async () => failure());
    respond.mockImplementation(reply([appointment("a", "2026-11-03")]));
    renderBlock();
    expect((await screen.findByRole("alert")).textContent).toContain(APPOINTMENTS_LOAD_FAILED);

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("listitem")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says there is no connection when nothing is loaded", () => {
    onlineManager.setOnline(false);
    renderBlock();
    expect(screen.getByRole("status").textContent).toBe(APPOINTMENTS_OFFLINE);
    expect(respond).not.toHaveBeenCalled();
  });

  it("says when the client has no appointments at all", async () => {
    renderBlock();
    expect(await screen.findByText(APPOINTMENTS_NONE)).not.toBeNull();
  });

  it("says when nothing is ahead", async () => {
    respond.mockImplementation(
      reply([
        appointment("cancelled", "2026-11-05", "cancelled"),
        appointment("past", "2026-10-01", "done"),
      ]),
    );
    renderBlock();
    expect(await screen.findByText(APPOINTMENTS_NO_UPCOMING)).not.toBeNull();
    expect(rows()).toEqual([]);
  });

  it("shows one appointment that is going on today", async () => {
    respond.mockImplementation(reply([appointment("a", "2026-11-02")]));
    renderBlock();
    await screen.findByRole("listitem");
    expect(rows()).toEqual(["сегодня, 9:00 · Услуга a"]);
    expect(screen.queryByText(/и ещё/)).toBeNull();
  });

  it("shows the two nearest and counts the rest", async () => {
    respond.mockImplementation(
      reply([
        appointment("c", "2026-11-17"),
        appointment("b", "2026-11-10"),
        appointment("a", "2026-11-03"),
      ]),
    );
    renderBlock();
    await screen.findByText("и ещё 1");
    expect(rows()).toEqual([
      "вт, 3 нояб., 9:00 · Услуга a",
      "вт, 10 нояб., 9:00 · Услуга b",
    ]);
  });

  it("keeps the rows when a refresh fails", async () => {
    respond.mockImplementation(reply([appointment("a", "2026-11-03")]));
    const client = renderBlock();
    await screen.findByRole("listitem");

    respond.mockImplementation(async () => failure());
    await act(() => client.refetchQueries({ queryKey: queryKeys.clients.appointments("c1") }));
    await waitFor(() =>
      expect(client.getQueryState(queryKeys.clients.appointments("c1"))?.status).toBe("error"),
    );
    expect(rows()).toEqual(["вт, 3 нояб., 9:00 · Услуга a"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
