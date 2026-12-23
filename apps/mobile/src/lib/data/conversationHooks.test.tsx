import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useConversations, useWaitingCount } from "./conversationHooks";
import type { Conversation } from "./conversations";
import { useEnableBot } from "./hooks";
import { queryKeys } from "./queryKeys";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPatch = jest.fn<Call>();

jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    PATCH: (path: string, init?: unknown) => mockPatch(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, gcTime: Infinity },
    mutations: { retry: false, gcTime: Infinity },
  },
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function failure() {
  return {
    error: { code: "INTERNAL", title: "Internal error", status: 500 },
    response: new Response(null, { status: 500 }),
  };
}

function summaryState() {
  return queryClient.getQueryState(queryKeys.conversations.summary);
}

describe("useWaitingCount", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPatch.mockReset();
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
    onlineManager.setOnline(true);
  });

  it("is 0 while loading and then the number from the server", async () => {
    mockGet.mockResolvedValue(ok({ waiting: 2 }));
    const { result } = await renderHook(() => useWaitingCount(), { wrapper });
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(2));
    expect(mockGet).toHaveBeenCalledWith("/conversations/summary", undefined);
  });

  it("is 0 when the request fails without earlier data", async () => {
    mockGet.mockResolvedValue(failure());
    const { result } = await renderHook(() => useWaitingCount(), { wrapper });
    await waitFor(() => expect(summaryState()?.status).toBe("error"));
    expect(result.current).toBe(0);
  });

  it("keeps the last known number when a refresh fails", async () => {
    mockGet.mockResolvedValue(ok({ waiting: 2 }));
    const { result } = await renderHook(() => useWaitingCount(), { wrapper });
    await waitFor(() => expect(result.current).toBe(2));

    mockGet.mockResolvedValue(failure());
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: queryKeys.conversations.summary });
    });
    await waitFor(() => expect(summaryState()?.status).toBe("error"));
    expect(result.current).toBe(2);
  });

  it("shows the cached number offline without a request", async () => {
    queryClient.setQueryData(queryKeys.conversations.summary, { waiting: 2 });
    onlineManager.setOnline(false);
    const { result } = await renderHook(() => useWaitingCount(), { wrapper });
    expect(result.current).toBe(2);
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe("useEnableBot and the waiting count", () => {
  beforeEach(() => {
    mockPatch.mockReset();
    queryClient.setQueryData(queryKeys.conversations.summary, { waiting: 2 });
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
  });

  it("marks the count as stale once the bot is on", async () => {
    mockPatch.mockResolvedValue(ok({ botEnabled: true }));
    const { result } = await renderHook(() => useEnableBot(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(summaryState()?.isInvalidated).toBe(true);
  });

  it("leaves the count as it is when turning the bot on fails", async () => {
    mockPatch.mockResolvedValue(failure());
    const { result } = await renderHook(() => useEnableBot(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync().catch(() => undefined);
    });
    expect(summaryState()?.isInvalidated).toBe(false);
  });
});

describe("useConversations", () => {
  function chats(from: number, size: number): Conversation[] {
    return Array.from({ length: size }, (_, i) => ({
      id: `chat-${from + i}`,
      clientId: `client-${from + i}`,
      clientName: null,
      clientPhone: "+77774102209",
      humanMode: false,
      waiting: false,
      windowClosesAt: null,
    }));
  }

  const settings = { timeZone: "Asia/Almaty" };

  /** Answers `/settings`, and `/conversations` with the page that `page` returns for the offset. */
  function serve(page: (offset: number) => unknown) {
    mockGet.mockImplementation(async (path, init) => {
      if (path === "/settings") return ok(settings);
      const { params } = init as { params: { query: { offset: number } } };
      return page(params.query.offset);
    });
  }

  function twoPages(offset: number) {
    return ok(offset === 0 ? chats(0, 50) : chats(50, 10));
  }

  function listCalls() {
    return mockGet.mock.calls.filter(([path]) => path === "/conversations");
  }

  async function renderList() {
    const hook = await renderHook(() => useConversations(), { wrapper });
    await waitFor(() => expect(hook.result.current.hasData).toBe(true));
    return hook.result;
  }

  beforeEach(() => {
    mockGet.mockReset();
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
    onlineManager.setOnline(true);
  });

  it("asks for the first page and then adds the next one", async () => {
    serve(twoPages);
    const result = await renderList();
    expect(listCalls()).toEqual([["/conversations", { params: { query: { limit: 50, offset: 0 } } }]]);
    expect(result.current.timeZone).toBe("Asia/Almaty");
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.conversations).toHaveLength(60));
    expect(listCalls()[1]).toEqual(["/conversations", { params: { query: { limit: 50, offset: 50 } } }]);
    expect(result.current.hasMore).toBe(false);
  });

  it("has no more pages after a short first page", async () => {
    serve(() => ok(chats(0, 3)));
    const result = await renderList();
    expect(result.current.hasMore).toBe(false);
  });

  it("reports a failed next page without calling it a failed refresh", async () => {
    serve((offset) => (offset === 0 ? ok(chats(0, 50)) : failure()));
    const result = await renderList();
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    expect(result.current.refreshError).toBeNull();
    expect(result.current.conversations).toHaveLength(50);
  });

  it("reports a failed refresh and keeps the rows", async () => {
    serve(twoPages);
    const result = await renderList();
    serve(() => failure());
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.refreshError).not.toBeNull());
    expect(result.current.moreFailed).toBe(false);
    expect(result.current.conversations).toHaveLength(50);
  });

  async function renderAfterFailedRefresh() {
    serve(twoPages);
    const result = await renderList();
    serve(() => failure());
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.refreshError).not.toBeNull());
    return result;
  }

  async function renderAfterFailedNextPage() {
    serve((offset) => (offset === 0 ? ok(chats(0, 50)) : failure()));
    const result = await renderList();
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    return result;
  }

  function offsets() {
    return listCalls().map(([, init]) => (init as { params: { query: { offset: number } } }).params.query.offset);
  }

  it("refreshes the loaded pages before the next one after a failed refresh", async () => {
    const result = await renderAfterFailedRefresh();
    serve((offset) => ok(offset === 0 ? chats(100, 50) : chats(50, 10)));
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.conversations).toHaveLength(60));
    expect(result.current.conversations?.[0]?.id).toBe("chat-100");
    expect(result.current.refreshError).toBeNull();
  });

  it("does not ask for the next page when that refresh fails again", async () => {
    const result = await renderAfterFailedRefresh();
    const before = offsets().length;
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.fetching).toBe(false));
    expect(offsets().slice(before)).toEqual([0]);
    expect(result.current.refreshError).not.toBeNull();
  });

  it("shows no failed refresh while refreshing after a failed next page", async () => {
    const result = await renderAfterFailedNextPage();
    serve(() => new Promise(() => undefined));
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.fetching).toBe(true));
    expect(result.current.refreshError).toBeNull();
    expect(result.current.moreFailed).toBe(false);
  });

  it("drops the next page error while the next page is asked for again", async () => {
    const result = await renderAfterFailedNextPage();
    serve(() => new Promise(() => undefined));
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.loadingMore).toBe(true));
    expect(result.current.moreFailed).toBe(false);
    expect(result.current.refreshError).toBeNull();
  });

  it("does not ask for the next page while the list is refreshing", async () => {
    serve(twoPages);
    const result = await renderList();
    serve(() => new Promise(() => undefined));
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.fetching).toBe(true));
    const before = listCalls().length;
    await act(async () => {
      result.current.loadMore();
    });
    expect(listCalls()).toHaveLength(before);
  });

  it("still adds the next page when a live update cancels its request", async () => {
    serve(twoPages);
    const result = await renderList();
    let held = false;
    serve((offset) => {
      if (offset === 0 || held) return twoPages(offset);
      held = true;
      return new Promise(() => undefined);
    });
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.loadingMore).toBe(true));

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    });

    await waitFor(() => expect(result.current.conversations).toHaveLength(60));
    expect(offsets()).toEqual([0, 50, 0, 50]);
  });

  it("has no data until the settings are loaded", async () => {
    mockGet.mockImplementation(async (path) =>
      path === "/settings" ? new Promise(() => undefined) : ok(chats(0, 1)),
    );
    const { result } = await renderHook(() => useConversations(), { wrapper });
    await waitFor(() => expect(result.current.conversations).toHaveLength(1));
    expect(result.current.hasData).toBe(false);
  });

  it("becomes stale when the conversations are invalidated", async () => {
    serve(twoPages);
    await renderList();
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.all,
        refetchType: "none",
      });
    });
    expect(queryClient.getQueryState(queryKeys.conversations.list)?.isInvalidated).toBe(true);
  });

  it("shows the cached list offline without a request", async () => {
    queryClient.setQueryData(queryKeys.settings, settings);
    queryClient.setQueryData(queryKeys.conversations.list, {
      pages: [chats(0, 2)],
      pageParams: [0],
    });
    onlineManager.setOnline(false);
    const { result } = await renderHook(() => useConversations(), { wrapper });
    expect(result.current.hasData).toBe(true);
    expect(result.current.conversations).toHaveLength(2);
    expect(mockGet).not.toHaveBeenCalled();
  });
});
