import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useWaitingCount } from "./conversationHooks";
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
