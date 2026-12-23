import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useChangeHumanMode, useConversation } from "./conversationHooks";
import type { Conversation } from "./conversations";
import type { Message } from "./messages";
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

function failure(status = 500, code = "INTERNAL") {
  return {
    error: { code, title: "Error", status },
    response: new Response(null, { status }),
  };
}

function gone() {
  return failure(404, "CONVERSATION_NOT_FOUND");
}

const ID = "chat-1";
const chat: Conversation = {
  id: ID,
  clientId: "client-1",
  clientName: null,
  clientPhone: "+77774102209",
  humanMode: false,
  waiting: true,
  windowClosesAt: null,
};
const settings = { timeZone: "Asia/Almaty", botEnabled: true };
const nextAt = "2026-09-22T09:00:00+05:00";

function messages(from: number, size: number): Message[] {
  return Array.from({ length: size }, (_, i) => ({
    id: `message-${from + i}`,
    at: "2026-09-18T09:12:00+05:00",
    author: "client",
    text: "Здравствуйте!",
  }));
}

interface Answers {
  conversation?: () => unknown;
  history?: (before: string | undefined) => unknown;
  stats?: () => unknown;
}

function twoPages(before: string | undefined) {
  return ok(before === undefined ? messages(0, 50) : messages(50, 10));
}

function serve({
  conversation = () => ok(chat),
  history = () => ok(messages(0, 2)),
  stats = () => ok({ nextAppointmentAt: nextAt }),
}: Answers = {}) {
  mockGet.mockImplementation(async (path, init) => {
    if (path === "/settings") return ok(settings);
    if (path === "/conversations/{id}") return conversation();
    if (path === "/clients/{id}/stats") return stats();
    const { params } = init as { params: { query: { before?: string } } };
    return history(params.query.before);
  });
}

function calls(path: string) {
  return mockGet.mock.calls.filter(([called]) => called === path);
}

function cursors() {
  return calls("/conversations/{id}/messages").map(
    ([, init]) => (init as { params: { query: { before?: string } } }).params.query.before,
  );
}

async function renderChat(id = ID) {
  const hook = await renderHook(() => useConversation(id), { wrapper });
  return hook.result;
}

async function renderLoaded() {
  const result = await renderChat();
  await waitFor(() => expect(result.current.hasData).toBe(true));
  return result;
}

function cachedChat() {
  return queryClient.getQueryData<Conversation>(queryKeys.conversations.one(ID));
}

beforeEach(() => {
  mockGet.mockReset();
  mockPatch.mockReset();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useConversation", () => {
  it("gives the chat, its history and the next appointment", async () => {
    serve();
    const result = await renderLoaded();
    await waitFor(() => expect(result.current.nextAppointmentAt).toBe(nextAt));
    expect(result.current.conversation).toEqual(chat);
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.timeZone).toBe("Asia/Almaty");
    expect(result.current.botEnabled).toBe(true);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.notFound).toBe(false);
    expect(mockGet).toHaveBeenCalledWith("/clients/{id}/stats", { params: { path: { id: "client-1" } } });
  });

  it("is not blocked by a failed stats request", async () => {
    serve({ stats: () => failure() });
    const result = await renderLoaded();
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.clients.stats("client-1"))?.status).toBe("error"),
    );
    expect(result.current.nextAppointmentAt).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.hasData).toBe(true);
  });

  it("asks for the messages before the last one and adds them", async () => {
    serve({ history: twoPages });
    const result = await renderLoaded();
    expect(result.current.hasMore).toBe(true);
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.messages).toHaveLength(60));
    expect(cursors()).toEqual([undefined, "message-49"]);
    expect(result.current.hasMore).toBe(false);
  });

  it("reports a failed next page without calling it a failed refresh", async () => {
    serve({ history: (before) => (before === undefined ? twoPages(before) : failure()) });
    const result = await renderLoaded();
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.moreFailed).toBe(true));
    expect(result.current.refreshError).toBeNull();
    expect(result.current.messages).toHaveLength(50);
  });

  it("still adds older messages when a live update cancels their request", async () => {
    serve({ history: twoPages });
    const result = await renderLoaded();
    let held = false;
    serve({
      history: (before) => {
        if (before === undefined || held) return twoPages(before);
        held = true;
        return new Promise(() => undefined);
      },
    });
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.loadingMore).toBe(true));

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    });

    await waitFor(() => expect(result.current.messages).toHaveLength(60));
  });

  function cacheList() {
    queryClient.setQueryData(queryKeys.conversations.list, { pages: [[chat]], pageParams: [0] });
  }

  it("takes the chat from the cached list while the history is loading", async () => {
    cacheList();
    serve({
      conversation: () => new Promise(() => undefined),
      history: () => new Promise(() => undefined),
    });
    const result = await renderChat();
    expect(result.current.conversation).toEqual(chat);
    expect(result.current.hasData).toBe(false);
  });

  it("takes the chat from the cached list offline without a request", async () => {
    cacheList();
    onlineManager.setOnline(false);
    const result = await renderChat();
    expect(result.current.conversation).toEqual(chat);
    expect(result.current.hasData).toBe(false);
    expect(mockGet).not.toHaveBeenCalled();
  });

  function cacheBoth(oneUpdatedAt: number, listUpdatedAt: number) {
    queryClient.setQueryData(queryKeys.conversations.one(ID), chat, { updatedAt: oneUpdatedAt });
    queryClient.setQueryData(
      queryKeys.conversations.list,
      { pages: [[{ ...chat, humanMode: true }]], pageParams: [0] },
      { updatedAt: listUpdatedAt },
    );
  }

  it("takes the list row when it is newer than the cached chat", async () => {
    cacheBoth(Date.now() - 60_000, Date.now() - 1_000);
    onlineManager.setOnline(false);
    const result = await renderChat();
    expect(result.current.conversation?.humanMode).toBe(true);
  });

  it("keeps a mode changed after the list was loaded", async () => {
    cacheBoth(Date.now() - 60_000, Date.now() - 1_000);
    onlineManager.setOnline(false);
    const result = await renderChat();
    await act(async () => {
      queryClient.setQueryData(queryKeys.conversations.one(ID), { ...chat, waiting: false });
    });
    await waitFor(() => expect(result.current.conversation?.waiting).toBe(false));
    expect(result.current.conversation?.humanMode).toBe(false);
  });

  it.each<[string, Answers]>([
    ["chat", { conversation: gone }],
    ["history", { history: gone }],
  ])("is not found when the %s request says so", async (_, answers) => {
    serve(answers);
    const result = await renderChat();
    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.error).toBeNull();
  });

  it("is not found without an id and asks for nothing about the chat", async () => {
    serve();
    const result = await renderChat("");
    await waitFor(() => expect(result.current.timeZone).toBe("Asia/Almaty"));
    expect(result.current.notFound).toBe(true);
    expect(calls("/conversations/{id}")).toHaveLength(0);
    expect(calls("/conversations/{id}/messages")).toHaveLength(0);
  });

  it("reports a server error", async () => {
    serve({ conversation: () => failure(), history: () => failure() });
    const result = await renderChat();
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.notFound).toBe(false);
  });

  it("asks for the next appointment again on refetch", async () => {
    serve();
    const result = await renderLoaded();
    await waitFor(() => expect(result.current.nextAppointmentAt).toBe(nextAt));
    const later = "2026-09-23T10:00:00+05:00";
    serve({ stats: () => ok({ nextAppointmentAt: later }) });
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.nextAppointmentAt).toBe(later));
    expect(calls("/clients/{id}/stats")).toHaveLength(2);
  });

  it("reports a failed refresh and keeps the messages", async () => {
    serve();
    const result = await renderLoaded();
    serve({ history: () => failure() });
    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.refreshError).not.toBeNull());
    expect(result.current.messages).toHaveLength(2);
  });
});

describe("useChangeHumanMode", () => {
  async function renderSwitch() {
    const hook = await renderHook(() => useChangeHumanMode(ID), { wrapper });
    return hook.result;
  }

  beforeEach(() => {
    queryClient.setQueryData(queryKeys.conversations.one(ID), chat);
  });

  it("sends the mode, keeps the answer and marks the lists as stale", async () => {
    queryClient.setQueryData(queryKeys.conversations.summary, { waiting: 1 });
    queryClient.setQueryData(queryKeys.conversations.list, { pages: [[chat]], pageParams: [0] });
    mockPatch.mockResolvedValue(ok({ ...chat, humanMode: true }));
    const result = await renderSwitch();
    await act(async () => {
      await result.current.mutateAsync(true);
    });
    expect(mockPatch).toHaveBeenCalledWith("/conversations/{id}", {
      params: { path: { id: ID } },
      body: { humanMode: true },
    });
    expect(cachedChat()?.humanMode).toBe(true);
    expect(queryClient.getQueryState(queryKeys.conversations.list)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.conversations.summary)?.isInvalidated).toBe(true);
  });

  it("is not undone by a request started before the switch", async () => {
    let answerOld: (value: Conversation) => void = () => undefined;
    const old = queryClient.prefetchQuery({
      queryKey: queryKeys.conversations.one(ID),
      queryFn: () =>
        new Promise<Conversation>((resolve) => {
          answerOld = resolve;
        }),
    });
    mockPatch.mockResolvedValue(ok({ ...chat, humanMode: true }));
    const result = await renderSwitch();
    await act(async () => {
      await result.current.mutateAsync(true);
      answerOld(chat);
      await old;
    });
    expect(cachedChat()?.humanMode).toBe(true);
  });

  it("keeps the old mode when the switch fails", async () => {
    mockPatch.mockResolvedValue(failure());
    const result = await renderSwitch();
    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });
    expect(cachedChat()?.humanMode).toBe(false);
  });
});
