// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";

import { useWebhookDeliveries } from "./webhookHooks";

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

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function requestedUrls(): URL[] {
  return respond.mock.calls.map(([request]) => new URL(request.url));
}

beforeEach(() => {
  respond.mockReset();
  respond.mockImplementation(async () => jsonResponse([]));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useWebhookDeliveries", () => {
  it("loads the older deliveries before the last loaded one", async () => {
    const full = Array.from({ length: 20 }, (_, i) => ({ id: `w${i}` }));
    respond.mockResolvedValueOnce(jsonResponse(full));

    const { result } = renderHook(() => useWebhookDeliveries(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    const [first, second] = requestedUrls();
    expect(first?.pathname).toBe("/admin/webhook-deliveries");
    expect(Object.fromEntries(first?.searchParams ?? [])).toEqual({ limit: "20" });
    expect(Object.fromEntries(second?.searchParams ?? [])).toEqual({ limit: "20", before: "w19" });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });

  it("asks for the log again after 30 seconds", async () => {
    vi.useFakeTimers();
    renderHook(() => useWebhookDeliveries(), { wrapper: wrapper() });
    await act(() => vi.advanceTimersByTimeAsync(0));

    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(respond).toHaveBeenCalledTimes(2);
  });

  it("does not poll a log that failed to load", async () => {
    vi.useFakeTimers();
    respond.mockImplementation(async () => new Response(null, { status: 500 }));
    const { result } = renderHook(() => useWebhookDeliveries(), { wrapper: wrapper() });
    await act(() => vi.advanceTimersByTimeAsync(0));

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(result.current.isError).toBe(true);
    expect(respond).toHaveBeenCalledTimes(1);
  });
});
