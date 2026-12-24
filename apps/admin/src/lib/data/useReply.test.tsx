// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";

import type { Conversation, Message } from "./conversations";
import { useConversation, useConversationMessages, useConversations, useConversationsSummary } from "./hooks";
import { queryKeys } from "./queryKeys";
import { useReply } from "./replyHooks";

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

const WINDOW = "2030-01-02T10:00:00+05:00";
const NEXT_WINDOW = "2030-01-03T10:00:00+05:00";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function message(id: string, author: Message["author"], text: string): Message {
  return { id, author, text, at: "2030-01-01T10:00:00+05:00" } as Message;
}

function conversation(id: string, humanMode = false, windowClosesAt = WINDOW): Conversation {
  return { id, humanMode, windowClosesAt } as Conversation;
}

/** What the next `POST` does: save the message, fail, or wait for `answer`. */
type PostMode = "save" | "network" | "hang" | number;

let server: {
  history: Message[];
  windowClosesAt: string;
  post: PostMode;
  getsFail: boolean;
  answer: (response: Response) => void;
};

async function serve(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const id = pathname.split("/")[2] ?? "";
  if (request.method === "POST") {
    const { text } = (await request.clone().json()) as { text: string };
    if (server.post === "network") throw new TypeError("Failed to fetch");
    if (server.post === "hang") {
      return new Promise<Response>((resolve) => {
        server.answer = resolve;
      });
    }
    if (server.post === 409) return jsonResponse({ code: "REPLY_WINDOW_CLOSED" }, 409);
    if (server.post !== "save") return jsonResponse({ code: "ANY" }, server.post);
    const saved = message("sent", "master", text);
    server.history = [saved, ...server.history];
    return jsonResponse(saved, 201);
  }
  if (server.getsFail) return new Response(null, { status: 500 });
  if (pathname.endsWith("/messages")) return jsonResponse(server.history);
  if (pathname === "/conversations/summary") return jsonResponse({ waiting: 0 });
  if (pathname === "/conversations") return jsonResponse([]);
  return jsonResponse(conversation(id, false, server.windowClosesAt));
}

const count = (method: string, path: string) =>
  respond.mock.calls.filter(
    ([request]) => request.method === method && new URL(request.url).pathname === path,
  ).length;

const posts = () => count("POST", "/conversations/c1/messages");

function setup() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      // The hook itself has to turn the repeats off.
      mutations: { retry: 3, retryDelay: 0 },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const open = (id = "c1") =>
    renderHook(
      () => {
        const one = useConversation(id);
        const messages = useConversationMessages(id);
        const reply = useReply(one.data ?? conversation(id), messages.data?.pages.flat());
        return { one, messages, reply };
      },
      { wrapper },
    );
  return { client, wrapper, open };
}

type Opened = ReturnType<ReturnType<typeof setup>["open"]>["result"];

async function loaded(result: Opened) {
  await waitFor(() => expect(result.current.messages.isSuccess).toBe(true));
  await waitFor(() => expect(result.current.one.isSuccess).toBe(true));
}

async function opened() {
  const context = setup();
  const view = context.open();
  await loaded(view.result);
  return { ...context, ...view };
}

function send(result: Opened, text: string): boolean {
  let started = false;
  act(() => {
    started = result.current.reply.send(text);
  });
  return started;
}

async function settled(result: Opened, outcome: string) {
  await waitFor(() => expect(result.current.reply.outcome).toBe(outcome));
}

beforeEach(() => {
  server = {
    history: [message("m1", "client", "Здравствуйте")],
    windowClosesAt: WINDOW,
    post: "save",
    getsFail: false,
    answer: () => {},
  };
  respond.mockReset();
  respond.mockImplementation(serve);
});

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe("useReply: sent", () => {
  it("sends the trimmed text once and shows it even when the reload fails", async () => {
    const { result } = await opened();
    act(() => result.current.reply.setDraft("  Приходите  "));
    server.post = "hang";

    expect(send(result, "  Приходите  ")).toBe(true);
    await waitFor(() => expect(posts()).toBe(1));
    server.getsFail = true;
    await act(async () => server.answer(jsonResponse(message("sent", "master", "Приходите"), 201)));

    await settled(result, "sent");
    const post = respond.mock.calls.find(([request]) => request.method === "POST")![0];
    expect(await post.json()).toEqual({ text: "Приходите" });
    await waitFor(() => expect(result.current.messages.data?.pages[0]?.[0]?.id).toBe("sent"));
    expect(result.current.one.data?.humanMode).toBe(true);
    expect(result.current.reply.fieldText).toBe("");
  });

  it("reloads the conversation, the history, the list and the count", async () => {
    const context = setup();
    const extra = renderHook(
      () => ({ list: useConversations("all"), summary: useConversationsSummary() }),
      { wrapper: context.wrapper },
    );
    const { result } = context.open();
    await loaded(result);
    await waitFor(() => expect(extra.result.current.list.isSuccess).toBe(true));
    await waitFor(() => expect(extra.result.current.summary.isSuccess).toBe(true));

    send(result, "Да");

    await waitFor(() => expect(count("GET", "/conversations/c1")).toBe(2));
    await waitFor(() => expect(count("GET", "/conversations/c1/messages")).toBe(2));
    await waitFor(() => expect(count("GET", "/conversations")).toBe(2));
    await waitFor(() => expect(count("GET", "/conversations/summary")).toBe(2));
  });

  it("does not double a message the history already has", async () => {
    const { client, result } = await opened();
    server.post = "hang";
    send(result, "Да");
    await waitFor(() => expect(posts()).toBe(1));
    const saved = message("sent", "master", "Да");
    server.history = [saved, ...server.history];
    await act(() => client.invalidateQueries({ queryKey: queryKeys.conversations.messages("c1") }));

    await act(async () => server.answer(jsonResponse(saved, 201)));

    await settled(result, "sent");
    expect(result.current.messages.data?.pages.flat().map(({ id }) => id)).toEqual(["sent", "m1"]);
  });

  it("is not overwritten by a history request started before the send", async () => {
    const { client, result } = await opened();
    let answerOld: (response: Response) => void = () => {};
    let held = false;
    respond.mockImplementation(async (request) => {
      const isHistory = request.method === "GET" && new URL(request.url).pathname.endsWith("/messages");
      if (!isHistory) return serve(request);
      // The reload after the send never answers, so only the old request could.
      return new Promise<Response>((resolve) => {
        if (!held) answerOld = resolve;
        held = true;
      });
    });
    act(() => {
      void client.refetchQueries({ queryKey: queryKeys.conversations.messages("c1") });
    });
    await waitFor(() => expect(held).toBe(true));

    send(result, "Да");
    await settled(result, "sent");
    await act(async () => answerOld(jsonResponse([message("m1", "client", "Здравствуйте")])));

    await waitFor(() => expect(result.current.messages.data?.pages[0]?.[0]?.id).toBe("sent"));
  });

  it("starts one request for two presses in a row", async () => {
    const { result } = await opened();
    server.post = "hang";

    let started: boolean[] = [];
    act(() => {
      started = [result.current.reply.send("Да"), result.current.reply.send("Да")];
    });

    expect(started).toEqual([true, false]);
    await waitFor(() => expect(result.current.reply.sending).toBe(true));
    expect(posts()).toBe(1);
  });

  it.each(["", "   \n "])("does not send %j", async (text) => {
    const { result } = await opened();

    expect(send(result, text)).toBe(false);

    expect(posts()).toBe(0);
  });

  it("does not send without a loaded history", async () => {
    server.getsFail = true;
    const { result } = setup().open();
    await waitFor(() => expect(result.current.messages.isError).toBe(true));

    expect(send(result, "Да")).toBe(false);

    expect(posts()).toBe(0);
  });
});

describe("useReply: unknown result", () => {
  it.each<PostMode>([500, 502, "network"])("never repeats by itself after %s", async (mode) => {
    const { client, result } = await opened();
    server.post = mode;

    send(result, "Да");
    await settled(result, "unknown");
    expect(result.current.reply.fieldText).toBe("Да");

    await act(() => client.invalidateQueries());
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    expect(posts()).toBe(1);

    expect(send(result, "Да")).toBe(false);
    expect(result.current.reply.asking).toBe(true);
    expect(posts()).toBe(1);

    act(() => result.current.reply.cancelRepeat());
    expect(result.current.reply.asking).toBe(false);
    expect(result.current.reply.fieldText).toBe("Да");
    expect(posts()).toBe(1);
  });

  it("sends once when the repeat is confirmed twice", async () => {
    const { result } = await opened();
    server.post = 500;
    send(result, "Да");
    await settled(result, "unknown");
    send(result, "Да");
    server.post = "hang";

    let started: boolean[] = [];
    act(() => {
      started = [result.current.reply.confirmRepeat(), result.current.reply.confirmRepeat()];
    });

    expect(started).toEqual([true, false]);
    expect(result.current.reply.asking).toBe(false);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it("does not wait for the network when offline", async () => {
    const { result } = await opened();
    act(() => onlineManager.setOnline(false));
    server.post = "network";

    send(result, "Да");

    await settled(result, "unknown");
    expect(posts()).toBe(1);
  });

  it("counts as sent once the history has the message", async () => {
    const { client, result } = await opened();
    server.post = 502;
    send(result, "Да");
    await settled(result, "unknown");
    send(result, "Да");
    expect(result.current.reply.asking).toBe(true);
    const confirmFromOldRender = result.current.reply.confirmRepeat;

    server.history = [message("m2", "master", "Да"), ...server.history];
    await act(() => client.invalidateQueries({ queryKey: queryKeys.conversations.messages("c1") }));

    await settled(result, "sent");
    expect(result.current.reply.fieldText).toBe("");
    expect(result.current.reply.asking).toBe(false);
    let started = true;
    act(() => {
      started = confirmFromOldRender();
    });
    expect(started).toBe(false);
    expect(posts()).toBe(1);
  });
});

describe("useReply: delivered after all", () => {
  async function unknownWithDraft(draft: string) {
    const context = await opened();
    server.post = 502;
    send(context.result, "Да");
    await settled(context.result, "unknown");
    act(() => context.result.current.reply.setDraft(draft));
    return context;
  }

  async function deliver({ client, result }: Awaited<ReturnType<typeof opened>>) {
    server.history = [message("m2", "master", "Да"), ...server.history];
    await act(() => client.invalidateQueries({ queryKey: queryKeys.conversations.messages("c1") }));
    await settled(result, "sent");
  }

  it("empties a field that still holds the delivered text", async () => {
    const context = await unknownWithDraft(" Да ");

    await deliver(context);

    const { result } = context;
    expect(result.current.reply.fieldText).toBe("");
    expect(send(result, result.current.reply.fieldText)).toBe(false);
    expect(posts()).toBe(1);

    act(() => result.current.reply.setDraft("Да"));
    expect(result.current.reply.fieldText).toBe("Да");
  });

  it("keeps another draft", async () => {
    const context = await unknownWithDraft("Да, в десять");

    await deliver(context);

    expect(context.result.current.reply.fieldText).toBe("Да, в десять");
  });

  it("empties the text left by a refused repeat", async () => {
    const context = await opened();
    const { result } = context;
    server.post = 502;
    send(result, "Да");
    await settled(result, "unknown");
    send(result, "Да");
    server.post = 400;
    act(() => void result.current.reply.confirmRepeat());
    await settled(result, "failed");
    expect(result.current.reply.fieldText).toBe("Да");

    server.history = [message("m2", "master", "Да"), ...server.history];
    await act(() =>
      context.client.invalidateQueries({ queryKey: queryKeys.conversations.messages("c1") }),
    );

    await waitFor(() => expect(result.current.reply.fieldText).toBe(""));
    expect(posts()).toBe(2);
  });
});

describe("useReply: refused", () => {
  it("repeats without a question after 400", async () => {
    const { result } = await opened();
    server.post = 400;
    send(result, "Да");
    await settled(result, "failed");
    expect(result.current.reply.fieldText).toBe("Да");

    expect(send(result, "Да")).toBe(true);

    expect(result.current.reply.asking).toBe(false);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it("keeps the text and the closed window until the client writes again", async () => {
    const { client, result } = await opened();
    server.post = 409;

    send(result, "Да");
    await settled(result, "windowClosed");
    expect(result.current.reply.windowRefused).toBe(true);

    server.windowClosesAt = NEXT_WINDOW;
    await act(() => client.invalidateQueries({ queryKey: queryKeys.conversations.one("c1") }));

    await waitFor(() => expect(result.current.reply.windowRefused).toBe(false));
    expect(result.current.reply.fieldText).toBe("Да");
  });
});

describe("useReply: leaving the conversation", () => {
  it.each<[number, string]>([
    [201, "sent"],
    [500, "unknown"],
  ])("still knows about the request after coming back (%s)", async (status, outcome) => {
    const { open, result, unmount } = await opened();
    server.post = "hang";
    send(result, "Да");
    await waitFor(() => expect(posts()).toBe(1));
    unmount();

    const back = open();
    await settled(back.result, "sending");
    expect(back.result.current.reply.fieldText).toBe("Да");

    const other = open("c2");
    await loaded(other.result);
    expect(other.result.current.reply.outcome).toBe("none");
    expect(other.result.current.reply.fieldText).toBe("");

    await act(async () => server.answer(jsonResponse(message("sent", "master", "Да"), status)));

    await settled(back.result, outcome);
    expect(back.result.current.reply.fieldText).toBe(outcome === "sent" ? "" : "Да");
    expect(other.result.current.reply.outcome).toBe("none");
  });
});
