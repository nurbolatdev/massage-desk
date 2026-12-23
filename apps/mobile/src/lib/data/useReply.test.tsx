import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useConversation } from "./conversationHooks";
import type { Conversation } from "./conversations";
import type { Message } from "./messages";
import { queryKeys } from "./queryKeys";
import { REPLY_HISTORY_FRESH_MS } from "./reply";
import { useReply } from "./replyHooks";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPost = jest.fn<Call>();

jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    POST: (path: string, init?: unknown) => mockPost(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, gcTime: Infinity },
    // The hook itself has to switch retries off.
    mutations: { retry: 3, retryDelay: 0 },
  },
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function ok(data: unknown, status = 200) {
  return { data, response: new Response(null, { status }) };
}

function failure(status: number, code = "INTERNAL") {
  return {
    error: { code, title: "Error", status },
    response: new Response(null, { status }),
  };
}

function deferred() {
  let resolve: (value: unknown) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<unknown>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const ID = "chat-1";
const chat: Conversation = {
  id: ID,
  clientId: "client-1",
  clientName: null,
  clientPhone: "+77774102209",
  humanMode: false,
  waiting: true,
  windowClosesAt: "2026-09-19T09:00:00+05:00",
};

function message(id: string, author: Message["author"], text: string): Message {
  return { id, author, text, at: "2026-09-18T09:12:00+05:00" };
}

const greeting = message("message-1", "client", "Здравствуйте!");
const TEXT = "Жду вас в три";
const saved = message("message-2", "master", TEXT);

let serverChat: Conversation;
let serverHistory: Message[];

function serve(history: () => unknown = () => ok(serverHistory), one: () => unknown = () => ok(serverChat)) {
  mockGet.mockImplementation(async (path) => {
    if (path === "/settings") return ok({ timeZone: "Asia/Almaty", botEnabled: true });
    if (path === "/conversations/{id}") return one();
    if (path === "/clients/{id}/stats") return ok({ nextAppointmentAt: null });
    return history();
  });
}

/** The server saves the reply and answers with it. */
function accept() {
  mockPost.mockImplementation(async (_, init) => {
    const { body } = init as { body: { text: string } };
    const reply = message(`message-${serverHistory.length + 1}`, "master", body.text);
    serverHistory = [reply, ...serverHistory];
    return ok(reply, 201);
  });
}

function gets(path: string) {
  return mockGet.mock.calls.filter(([called]) => called === path).length;
}

async function renderReply(id = ID) {
  return renderHook(
    () => {
      const screen = useConversation(id);
      return { screen, reply: useReply(id, screen.conversation, screen.messages) };
    },
    { wrapper },
  );
}

async function renderLoaded() {
  const hook = await renderReply();
  await waitFor(() => expect(hook.result.current.screen.hasData).toBe(true));
  return hook;
}

type Rendered = Awaited<ReturnType<typeof renderLoaded>>["result"];

async function run(action: () => void) {
  await act(async () => {
    action();
  });
}

async function settled() {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

async function send(result: Rendered, text = TEXT, quick = false) {
  await run(() => result.current.reply.send(text, quick));
  await settled();
}

async function type(result: Rendered, text: string) {
  await run(() => result.current.reply.setDraft(text));
}

async function refetch(result: Rendered) {
  await run(() => result.current.screen.refetch());
  await settled();
}

async function expectOutcome(result: Rendered, outcome: string) {
  await waitFor(() => expect(result.current.reply.outcome).toBe(outcome));
}

function cachedHistory() {
  const data = queryClient.getQueryData<InfiniteData<Message[], string | null>>(queryKeys.conversations.messages(ID));
  return data?.pages.flat() ?? [];
}

function cachedChat() {
  return queryClient.getQueryData<Conversation>(queryKeys.conversations.one(ID));
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  serverChat = chat;
  serverHistory = [greeting];
  serve();
  accept();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useReply after a successful send", () => {
  it("sends the trimmed text and keeps the answer even if the next requests fail", async () => {
    queryClient.setQueryData(queryKeys.conversations.summary, { waiting: 1 });
    queryClient.setQueryData(queryKeys.conversations.list, { pages: [[chat]], pageParams: [0] });
    const { result } = await renderLoaded();
    await type(result, `  ${TEXT}\n`);
    serve(
      () => failure(500),
      () => failure(500),
    );

    await send(result, result.current.reply.fieldText);

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0]?.[0]).toBe("/conversations/{id}/messages");
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({ params: { path: { id: ID } }, body: { text: TEXT } });
    await expectOutcome(result, "sent");
    expect(cachedHistory()).toEqual([saved, greeting]);
    expect(cachedChat()?.humanMode).toBe(true);
    expect(result.current.reply.fieldText).toBe("");
    expect(queryClient.getQueryState(queryKeys.conversations.list)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.conversations.summary)?.isInvalidated).toBe(true);
  });

  it("does not add the message twice when a refresh brought it first", async () => {
    const answer = deferred();
    mockPost.mockReturnValue(answer.promise);
    const { result } = await renderLoaded();
    await run(() => result.current.reply.send(TEXT, false));
    serverHistory = [saved, greeting];
    await run(() => result.current.screen.refetch());
    await waitFor(() => expect(result.current.screen.messages).toHaveLength(2));

    await run(() => answer.resolve(ok(saved, 201)));
    await settled();

    expect(cachedHistory()).toEqual([saved, greeting]);
  });

  it("is not undone by a history request started before the send", async () => {
    const old = deferred();
    const { result } = await renderLoaded();
    let asked = false;
    serve(() => {
      if (asked) return new Promise(() => undefined);
      asked = true;
      return old.promise;
    });
    await run(() => result.current.screen.refetch());
    await waitFor(() => expect(asked).toBe(true));

    await run(() => result.current.reply.send(TEXT, false));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await run(() => old.resolve(ok([greeting])));

    expect(cachedHistory().map(({ text }) => text)).toEqual([TEXT, greeting.text]);
  });
});

describe("useReply against repeats", () => {
  it("sends once for two presses in a row", async () => {
    const { result } = await renderLoaded();
    await run(() => {
      result.current.reply.send(TEXT, false);
      result.current.reply.send(TEXT, false);
    });
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("asks before sending the same text again, even from an outdated render", async () => {
    const { result } = await renderLoaded();
    const before = result.current.reply;
    await run(() => before.send(TEXT, true));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    await run(() => before.send(TEXT, true));

    await waitFor(() => expect(result.current.reply.repeat).toBe("same"));
    expect(mockPost).toHaveBeenCalledTimes(1);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(result.current.reply.repeat).toBeNull());
  });

  it("does not wait for the internet to come back", async () => {
    const { result } = await renderLoaded();
    await run(() => onlineManager.setOnline(false));
    await run(() => result.current.reply.send(TEXT, false));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it.each<[string, () => Promise<unknown>]>([
    ["500", async () => failure(500)],
    ["502", async () => failure(502)],
    ["a network failure", () => Promise.reject(new TypeError("Network request failed"))],
  ])("does not know the outcome after %s and never repeats on its own", async (_, answer) => {
    mockPost.mockImplementation(answer);
    const { result } = await renderLoaded();
    await type(result, TEXT);
    const histories = gets("/conversations/{id}/messages");
    const chats = gets("/conversations/{id}");

    await send(result);

    await expectOutcome(result, "unknown");
    expect(result.current.reply.fieldText).toBe(TEXT);
    expect(gets("/conversations/{id}/messages")).toBeGreaterThan(histories);
    expect(gets("/conversations/{id}")).toBeGreaterThan(chats);
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    await run(() => onlineManager.setOnline(false));
    await run(() => onlineManager.setOnline(true));
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(1);

    await send(result, "Другой текст");
    await waitFor(() => expect(result.current.reply.repeat).toBe("unknown"));
    expect(mockPost).toHaveBeenCalledTimes(1);

    await run(() => result.current.reply.cancelRepeat());
    expect(result.current.reply.repeat).toBeNull();
    expect(result.current.reply.fieldText).toBe(TEXT);

    await send(result);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(2);

    await send(result);
    await waitFor(() => expect(result.current.reply.repeat).toBe("unknown"));
    await run(() => {
      result.current.reply.confirmRepeat();
      result.current.reply.confirmRepeat();
    });
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(3);
  });

  it("counts the reply as sent once the history has it and drops the question", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    await send(result);
    await waitFor(() => expect(result.current.reply.repeat).toBe("unknown"));
    const asked = result.current.reply;

    serverHistory = [saved, greeting];
    await refetch(result);

    await expectOutcome(result, "sent");
    expect(result.current.reply.fieldText).toBe("");
    expect(result.current.reply.repeat).toBeNull();
    await run(() => asked.confirmRepeat());
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

describe("useReply with an earlier unconfirmed reply", () => {
  const OTHER = "Да, приходите";

  it.each<[string, () => void]>([
    ["sent", () => accept()],
    ["failed", () => mockPost.mockResolvedValue(failure(400))],
  ])("asks again after a quick reply is %s", async (outcome, answer) => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    answer();
    await send(result, OTHER, true);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    await expectOutcome(result, outcome);

    await send(result);

    await waitFor(() => expect(result.current.reply.repeat).toBe("unknown"));
    expect(mockPost).toHaveBeenCalledTimes(2);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(3);
  });

  it("does not ask once the history has it", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await send(result);
    accept();
    await send(result, OTHER, true);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    serverHistory = [message("message-4", "client", "Ок"), message("message-3", "master", TEXT), ...serverHistory];
    await refetch(result);

    await send(result);

    expect(result.current.reply.repeat).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(3);
  });

  it("keeps asking after a retry is refused until a confirmed one is sent", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await send(result);
    mockPost.mockResolvedValue(failure(400));
    await send(result);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    await expectOutcome(result, "failed");
    accept();
    await send(result, OTHER, true);
    await expectOutcome(result, "sent");

    await send(result);

    await waitFor(() => expect(result.current.reply.repeat).toBe("unknown"));
    expect(mockPost).toHaveBeenCalledTimes(3);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    expect(mockPost).toHaveBeenCalledTimes(4);
    serverHistory = [message("message-9", "client", "Ок"), ...serverHistory];
    await refetch(result);

    await send(result);

    expect(result.current.reply.repeat).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(5);
  });

  it("trusts a match after a few minutes of typing", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    const later = Date.now() + 2 * 60_000;
    const clock = jest.spyOn(Date, "now").mockReturnValue(later);
    await send(result);
    clock.mockRestore();
    serverHistory = [saved, greeting];
    await refetch(result);

    await expectOutcome(result, "sent");
    expect(result.current.reply.fieldText).toBe("");
  });

  it("does not trust a match when the history was old at the press", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    const later = Date.now() + REPLY_HISTORY_FRESH_MS + 60_000;
    const clock = jest.spyOn(Date, "now").mockReturnValue(later);
    await send(result);
    clock.mockRestore();
    serverHistory = [saved, greeting];
    await refetch(result);

    await waitFor(() => expect(result.current.screen.messages).toHaveLength(2));
    expect(result.current.reply.outcome).toBe("unknown");
  });
});

describe("useReply after a refusal", () => {
  it("lets a rejected reply be sent again without a question", async () => {
    mockPost.mockResolvedValue(failure(400, "VALIDATION_FAILED"));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    await expectOutcome(result, "failed");
    expect(result.current.reply.fieldText).toBe(TEXT);

    await send(result);

    expect(result.current.reply.repeat).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  it("treats the window as closed until the client writes again", async () => {
    mockPost.mockResolvedValue(failure(409, "REPLY_WINDOW_CLOSED"));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    await expectOutcome(result, "windowClosed");
    expect(result.current.reply.windowRefused).toBe(true);
    expect(result.current.reply.fieldText).toBe(TEXT);

    serverChat = { ...chat, windowClosesAt: "2026-09-20T09:00:00+05:00" };
    await refetch(result);

    await waitFor(() => expect(result.current.reply.windowRefused).toBe(false));
    expect(result.current.reply.fieldText).toBe(TEXT);
  });
});

describe("useReply with a quick reply", () => {
  const QUICK = "Да, приходите";

  it.each<[string, () => void]>([
    ["sent", () => accept()],
    ["failed", () => mockPost.mockResolvedValue(failure(400))],
  ])("keeps the typed text when it is %s", async (outcome, answer) => {
    answer();
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result, QUICK, true);
    await expectOutcome(result, outcome);
    expect(result.current.reply.fieldText).toBe(TEXT);
  });

  it.each<[string, () => void]>([
    ["sent", () => accept()],
    ["failed", () => mockPost.mockResolvedValue(failure(400))],
  ])("never puts its own text into the field when it is %s", async (outcome, answer) => {
    answer();
    const { result } = await renderLoaded();
    await send(result, QUICK, true);
    await expectOutcome(result, outcome);
    expect(result.current.reply.fieldText).toBe("");
  });

  it("keeps the text of an earlier failed reply", async () => {
    mockPost.mockResolvedValue(failure(400));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    await expectOutcome(result, "failed");

    await send(result, QUICK, true);

    expect(result.current.reply.fieldText).toBe(TEXT);
  });

  it("drops the text of an unknown reply once the history has it", async () => {
    mockPost.mockResolvedValue(failure(502));
    const { result } = await renderLoaded();
    await type(result, TEXT);
    await send(result);
    accept();
    await send(result, QUICK, true);
    await run(() => result.current.reply.confirmRepeat());
    await settled();
    await expectOutcome(result, "sent");
    expect(result.current.reply.fieldText).toBe(TEXT);

    // The server numbers a message before sending it, so the unknown one is below.
    const [quickReply, ...older] = serverHistory;
    serverHistory = [quickReply as Message, message("message-9", "master", TEXT), ...older];
    await refetch(result);

    await waitFor(() => expect(result.current.reply.fieldText).toBe(""));
    await send(result, result.current.reply.fieldText);
    expect(mockPost).toHaveBeenCalledTimes(2);
  });
});

describe("useReply after leaving the chat", () => {
  async function leaveWhileSending() {
    const answer = deferred();
    mockPost.mockReturnValue(answer.promise);
    const first = await renderLoaded();
    await type(first.result, TEXT);
    await run(() => first.result.current.reply.send(TEXT, false));
    await first.unmount();
    const { result } = await renderLoaded();
    await expectOutcome(result, "sending");
    expect(result.current.reply.sending).toBe(true);
    expect(result.current.reply.fieldText).toBe(TEXT);
    return { answer, result };
  }

  it("shows the sending and then the success", async () => {
    const { answer, result } = await leaveWhileSending();
    serverHistory = [saved, greeting];
    await run(() => answer.resolve(ok(saved, 201)));
    await expectOutcome(result, "sent");
    expect(result.current.reply.fieldText).toBe("");
    expect(cachedHistory()[0]?.id).toBe(saved.id);
  });

  it("shows that the outcome of a failed send is unknown", async () => {
    const { answer, result } = await leaveWhileSending();
    await run(() => answer.reject(new TypeError("Network request failed")));
    await expectOutcome(result, "unknown");
    expect(result.current.reply.fieldText).toBe(TEXT);

    const other = await renderReply("chat-2");
    expect(other.result.current.reply.outcome).toBe("none");
    expect(other.result.current.reply.fieldText).toBe("");
  });
});

describe("useReply with nothing to send", () => {
  it.each(["", "   \n "])("ignores %j", async (text) => {
    const { result } = await renderLoaded();
    await send(result, text);
    expect(mockPost).not.toHaveBeenCalled();
    expect(result.current.reply.outcome).toBe("none");
  });
});
