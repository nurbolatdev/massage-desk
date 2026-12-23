// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";

import type { ConversationFilter } from "./conversations";
import {
  useChangeHumanMode,
  useConversation,
  useConversationMessages,
  useConversations,
  useConversationsSummary,
} from "./hooks";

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
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("useConversations", () => {
  it.each<[ConversationFilter, Record<string, string>]>([
    ["all", { limit: "50", offset: "0" }],
    ["waiting", { waiting: "true", limit: "50", offset: "0" }],
    ["handedOver", { humanMode: "true", limit: "50", offset: "0" }],
  ])("requests the %s filter", async (filter, query) => {
    const { result } = renderHook(() => useConversations(filter), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url] = requestedUrls();
    expect(url?.pathname).toBe("/conversations");
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual(query);
  });

  it("loads the next page at offset=50", async () => {
    const full = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}` }));
    respond.mockResolvedValueOnce(jsonResponse(full));

    const { result } = renderHook(() => useConversations("all"), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(requestedUrls()[1]?.searchParams.get("offset")).toBe("50");
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });
});

describe("conversation hooks", () => {
  function renderBoth() {
    return renderHook(
      () => ({ list: useConversations("all"), summary: useConversationsSummary() }),
      { wrapper: wrapper() },
    );
  }

  const paths = () => requestedUrls().map((url) => url.pathname).sort();

  it("asks for the list and the count again after 30 seconds", async () => {
    vi.useFakeTimers();
    renderBoth();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(paths()).toEqual(["/conversations", "/conversations/summary"]);

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(paths()).toEqual([
      "/conversations",
      "/conversations",
      "/conversations/summary",
      "/conversations/summary",
    ]);
  });

  it("sends no request while offline", async () => {
    onlineManager.setOnline(false);

    const { result } = renderBoth();

    await waitFor(() => expect(result.current.list.fetchStatus).toBe("paused"));
    expect(result.current.summary.fetchStatus).toBe("paused");
    expect(respond).not.toHaveBeenCalled();
  });
});

describe("conversation view hooks", () => {
  const full = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}` }));

  it("loads the older messages before the last loaded one", async () => {
    respond.mockResolvedValueOnce(jsonResponse(full));

    const { result } = renderHook(() => useConversationMessages("c1"), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    const [first, second] = requestedUrls();
    expect(first?.pathname).toBe("/conversations/c1/messages");
    expect(Object.fromEntries(first?.searchParams ?? [])).toEqual({ limit: "50" });
    expect(Object.fromEntries(second?.searchParams ?? [])).toEqual({ limit: "50", before: "m49" });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });

  it("asks for the conversation and its messages again after 30 seconds", async () => {
    vi.useFakeTimers();
    renderHook(
      () => ({ one: useConversation("c1"), messages: useConversationMessages("c1") }),
      { wrapper: wrapper() },
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(requestedUrls().map((url) => url.pathname).sort()).toEqual([
      "/conversations/c1",
      "/conversations/c1",
      "/conversations/c1/messages",
      "/conversations/c1/messages",
    ]);
  });

  it("does not poll messages that failed to load", async () => {
    vi.useFakeTimers();
    respond.mockImplementation(async () => new Response(null, { status: 500 }));
    const { result } = renderHook(() => useConversationMessages("c1"), { wrapper: wrapper() });
    await act(() => vi.advanceTimersByTimeAsync(0));

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(result.current.isError).toBe(true);
    expect(respond).toHaveBeenCalledTimes(1);
  });
});

describe("useChangeHumanMode", () => {
  function renderAll() {
    return renderHook(
      () => ({
        one: useConversation("c1"),
        list: useConversations("all"),
        summary: useConversationsSummary(),
        messages: useConversationMessages("c1"),
        change: useChangeHumanMode("c1"),
      }),
      { wrapper: wrapper() },
    );
  }

  const conversation = (humanMode: boolean) => ({ id: "c1", humanMode });
  const count = (method: string, path: string) =>
    respond.mock.calls.filter(
      ([request]) => request.method === method && new URL(request.url).pathname === path,
    ).length;

  /** `patchStatus` 200 switches the mode on the server, anything else fails. */
  function serve(patchStatus = 200) {
    let humanMode = false;
    respond.mockImplementation(async (request) => {
      const { pathname } = new URL(request.url);
      if (request.method === "PATCH") {
        if (patchStatus !== 200) return new Response(null, { status: patchStatus });
        humanMode = true;
        return jsonResponse(conversation(humanMode));
      }
      return jsonResponse(pathname === "/conversations/c1" ? conversation(humanMode) : []);
    });
  }

  it("sends one PATCH and shows the answer at once", async () => {
    serve();
    const { result } = renderAll();
    await waitFor(() => expect(result.current.one.isSuccess).toBe(true));

    await act(() => result.current.change.mutateAsync(true));

    await waitFor(() => expect(result.current.one.data?.humanMode).toBe(true));
    const sent = respond.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "PATCH");
    expect(sent).toHaveLength(1);
    expect(new URL(sent[0]!.url).pathname).toBe("/conversations/c1");
    expect(await sent[0]!.json()).toEqual({ humanMode: true });
  });

  it("is not overwritten by a request started before the change", async () => {
    let answerOld: (response: Response) => void = () => {};
    respond.mockImplementation(async (request) => {
      if (request.method === "PATCH") return jsonResponse(conversation(true));
      // The reload after the change never answers, so only the old request could.
      return new Promise<Response>((resolve) => {
        if (count("GET", "/conversations/c1") === 1) answerOld = resolve;
      });
    });
    const { result } = renderHook(
      () => ({ one: useConversation("c1"), change: useChangeHumanMode("c1") }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(count("GET", "/conversations/c1")).toBe(1));

    await act(() => result.current.change.mutateAsync(true));
    await act(async () => answerOld(jsonResponse(conversation(false))));

    await waitFor(() => expect(result.current.one.data?.humanMode).toBe(true));
  });

  it.each([200, 500])(
    "asks for the conversation, the list and the count again after %s",
    async (status) => {
      serve(status);
      const { result } = renderAll();
      await waitFor(() => expect(result.current.messages.isSuccess).toBe(true));
      await waitFor(() => expect(result.current.one.isSuccess).toBe(true));
      await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
      await waitFor(() => expect(result.current.summary.isSuccess).toBe(true));

      act(() => result.current.change.mutate(true));

      await waitFor(() => expect(count("GET", "/conversations/c1")).toBe(2));
      await waitFor(() => expect(count("GET", "/conversations")).toBe(2));
      await waitFor(() => expect(count("GET", "/conversations/summary")).toBe(2));
      expect(count("GET", "/conversations/c1/messages")).toBe(1);
    },
  );

  it("fails offline instead of waiting for the network", async () => {
    onlineManager.setOnline(false);
    respond.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useChangeHumanMode("c1"), { wrapper: wrapper() });

    act(() => result.current.mutate(true));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isPaused).toBe(false);
  });
});
