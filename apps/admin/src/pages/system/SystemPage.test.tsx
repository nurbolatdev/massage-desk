// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import { SHOW_MORE } from "@/lib/data/clients";
import {
  REFRESH,
  REFRESHING,
  type WebhookDelivery,
  WEBHOOK_STATUS_LABEL,
  WEBHOOKS_EMPTY_TITLE,
  WEBHOOKS_LABEL,
  WEBHOOKS_LOAD_FAILED,
  WEBHOOKS_MORE_FAILED,
  WEBHOOKS_OFFLINE_TITLE,
  WEBHOOKS_REFRESH_FAILED,
  WEBHOOKS_REFRESH_MS,
} from "@/lib/data/webhooks";

import { SystemPage } from "./SystemPage";

const logReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const settingsReply = vi.hoisted(() => vi.fn<() => Promise<Response>>());
const methods = vi.hoisted((): string[] => []);

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => {
      methods.push(r.method);
      return new URL(r.url).pathname === "/settings" ? settingsReply() : logReply(r);
    },
  }),
  unwrap,
}));

function delivery(id: string, detail = "text"): WebhookDelivery {
  return {
    id,
    receivedAt: "2026-11-02T09:12:03+05:00",
    kind: "message",
    detail,
    signatureValid: true,
    status: "processed",
    error: null,
    durationMs: 412,
  };
}

function fullPage(): WebhookDelivery[] {
  return Array.from({ length: 20 }, (_, i) => delivery(`w${i}`));
}

const failure = (status = 500) => Response.json({ title: "error" }, { status });

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SystemPage />
    </QueryClientProvider>,
  );
}

const log = () => screen.getByRole("region", { name: WEBHOOKS_LABEL });
const statusCard = () => screen.queryByRole("region", { name: WEBHOOK_STATUS_LABEL });
const refresh = () => screen.getByRole("button", { name: new RegExp(`${REFRESH}|${REFRESHING}`) });
const more = () => screen.getByRole("button", { name: SHOW_MORE });
const dataRows = () => within(log()).getAllByRole("row").slice(1);
const poll = () => act(() => vi.advanceTimersByTimeAsync(WEBHOOKS_REFRESH_MS));

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  onlineManager.setOnline(false);
  window.dispatchEvent(new Event("offline"));
}

/** A reply that waits until the test answers it. */
function holdReply() {
  let answer: (response: Response) => void = () => {};
  logReply.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
  );
  return (response: Response) => act(async () => answer(response));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-11-02T04:14:30Z") });
  methods.length = 0;
  logReply.mockReset();
  logReply.mockImplementation(async () => Response.json([delivery("a")]));
  settingsReply.mockReset();
  settingsReply.mockImplementation(async () => Response.json({ timeZone: "Asia/Almaty" }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("SystemPage", () => {
  it("shows a skeleton, then the webhook status and the log", async () => {
    renderPage();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Система" })).not.toBeNull();
    expect(await screen.findByText("message · text")).not.toBeNull();
    expect(await within(log()).findByText("09:12:03")).not.toBeNull();
    expect(within(statusCard() as HTMLElement).getByText("Работает")).not.toBeNull();
    expect(screen.queryByRole("button", { name: SHOW_MORE })).toBeNull();
    expect(new Set(methods)).toEqual(new Set(["GET"]));
  });

  it("has no status card for an empty log", async () => {
    logReply.mockImplementation(async () => Response.json([]));
    renderPage();
    expect(await screen.findByText(WEBHOOKS_EMPTY_TITLE)).not.toBeNull();
    expect(statusCard()).toBeNull();
  });

  it("shows the load error and retries", async () => {
    logReply.mockResolvedValueOnce(failure());
    renderPage();
    expect(await screen.findByText(WEBHOOKS_LOAD_FAILED)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("message · text")).not.toBeNull();
  });

  it("shows the code of a refused request", async () => {
    logReply.mockImplementation(async () => failure(403));
    renderPage();
    expect(await screen.findByText("Сервер ответил с ошибкой. Код: 403.")).not.toBeNull();
  });

  it("says there is no internet when nothing is loaded", async () => {
    goOffline();
    renderPage();
    expect(await screen.findByText(WEBHOOKS_OFFLINE_TITLE)).not.toBeNull();
    expect(refresh().getAttribute("aria-disabled")).toBe("true");
    expect(logReply).not.toHaveBeenCalled();
  });

  it("keeps the rows and warns when a refresh fails", async () => {
    renderPage();
    await screen.findByText("message · text");
    logReply.mockImplementation(async () => failure());
    fireEvent.click(refresh());
    expect((await screen.findByRole("status")).textContent).toBe(WEBHOOKS_REFRESH_FAILED);
    expect(screen.getByText("message · text")).not.toBeNull();
  });

  it("asks once on refresh and keeps the focus on the busy button", async () => {
    renderPage();
    await screen.findByText("message · text");
    const answer = holdReply();
    refresh().focus();
    fireEvent.click(refresh());
    fireEvent.click(refresh());
    await waitFor(() => expect(refresh().textContent).toBe(REFRESHING));
    expect(refresh().getAttribute("aria-disabled")).toBe("true");
    expect(logReply).toHaveBeenCalledTimes(2);

    await answer(Response.json([delivery("b", "audio")]));
    expect(await screen.findByText("message · audio")).not.toBeNull();
    expect(refresh().textContent).toBe(REFRESH);
    expect(refresh().getAttribute("aria-disabled")).toBe("false");
    expect(document.activeElement).toBe(refresh());
  });

  it("does not change the button while polling", async () => {
    renderPage();
    await screen.findByText("message · text");
    holdReply();
    await poll();
    expect(logReply).toHaveBeenCalledTimes(2);
    expect(refresh().textContent).toBe(REFRESH);
    expect(refresh().getAttribute("aria-disabled")).toBe("false");
  });

  it("does not load more while a manual refresh is running", async () => {
    logReply.mockResolvedValueOnce(Response.json(fullPage()));
    renderPage();
    await screen.findByRole("button", { name: SHOW_MORE });
    const answer = holdReply();
    fireEvent.click(refresh());
    await waitFor(() => expect(refresh().textContent).toBe(REFRESHING));
    expect(more().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(more());
    expect(logReply).toHaveBeenCalledTimes(2);

    await answer(Response.json([delivery("b", "audio")]));
    expect(await screen.findByText("message · audio")).not.toBeNull();
  });

  it("asks for nothing offline", async () => {
    logReply.mockResolvedValueOnce(Response.json(fullPage()));
    renderPage();
    await screen.findByRole("button", { name: SHOW_MORE });
    act(() => goOffline());
    expect(refresh().getAttribute("aria-disabled")).toBe("true");
    expect(more().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(refresh());
    fireEvent.click(more());
    expect(logReply).toHaveBeenCalledTimes(1);
    expect(dataRows()).toHaveLength(20);
  });

  it("loads older deliveries below and moves focus to the card at the end", async () => {
    logReply.mockResolvedValueOnce(Response.json(fullPage()));
    logReply.mockResolvedValueOnce(Response.json([delivery("last", "image")]));
    renderPage();
    await screen.findByRole("button", { name: SHOW_MORE });
    more().focus();
    fireEvent.click(more());
    expect(await screen.findByText("message · image")).not.toBeNull();
    const request = logReply.mock.calls[1]?.[0];
    expect(new URL(request?.url ?? "").searchParams.get("before")).toBe("w19");
    expect(dataRows()).toHaveLength(21);
    expect(dataRows()[20]?.textContent).toContain("message · image");
    await waitFor(() => expect(document.activeElement).toBe(log()));
  });

  it("explains a failed next page and lets it be retried", async () => {
    logReply.mockResolvedValueOnce(Response.json(fullPage()));
    logReply.mockResolvedValueOnce(failure());
    renderPage();
    await screen.findByRole("button", { name: SHOW_MORE });
    fireEvent.click(more());
    expect((await screen.findByRole("alert")).textContent).toBe(WEBHOOKS_MORE_FAILED);
    expect(screen.queryByText(WEBHOOKS_REFRESH_FAILED)).toBeNull();

    logReply.mockResolvedValueOnce(Response.json([delivery("last", "image")]));
    fireEvent.click(more());
    expect(await screen.findByText("message · image")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the log with full dates when the time zone does not load", async () => {
    settingsReply.mockImplementation(async () => failure());
    renderPage();
    expect(await within(await screen.findByRole("table")).findByText(/2 нояб\./)).not.toBeNull();
  });
});
