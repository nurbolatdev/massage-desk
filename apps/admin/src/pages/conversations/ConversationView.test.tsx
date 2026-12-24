// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import { APPOINTMENTS_LOAD_FAILED } from "@/lib/data/clientVisits";
import {
  type Conversation,
  MESSAGES_EARLIER,
  MESSAGES_EMPTY,
  MESSAGES_LOAD_FAILED,
  MESSAGES_MORE_FAILED,
  MESSAGES_OFFLINE_TEXT,
  MESSAGES_REFRESH_FAILED,
  BOT_DISABLED,
  MODE_FAILED,
  type Message,
  PICK_CONVERSATION,
  CONVERSATION_LABEL,
} from "@/lib/data/conversations";
import { queryKeys } from "@/lib/data/queryKeys";
import {
  REPEAT_CANCEL_LABEL,
  REPEAT_CONFIRM_LABEL,
  REPEAT_TITLE,
  REPLY_BOT_HINT,
  REPLY_NEVER_WROTE_NOTICE,
  REPLY_NOT_SENT_TEXT,
  REPLY_OFFLINE_TEXT,
  REPLY_UNKNOWN_TEXT,
  REPLY_WINDOW_CLOSED_NOTICE,
  SENDING_LABEL,
} from "@/lib/data/reply";

import { ConversationView } from "./ConversationView";

const oneReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const messagesReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const settingsReply = vi.hoisted(() => vi.fn<() => Promise<Response>>());
const patchReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const postReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const appointmentsReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => {
      const path = new URL(r.url).pathname;
      if (path === "/settings") return settingsReply();
      if (path.startsWith("/clients/")) return appointmentsReply(r);
      if (r.method === "PATCH") return patchReply(r);
      if (r.method === "POST") return postReply(r);
      return path.endsWith("/messages") ? messagesReply(r) : oneReply(r);
    },
  }),
  unwrap,
}));

function conversation(id: string, name: string | null = `Клиент ${id}`): Conversation {
  return {
    id,
    clientId: `client-${id}`,
    clientName: name,
    clientPhone: "+77010000000",
    humanMode: false,
    waiting: false,
    windowClosesAt: null,
  };
}

function message(id: string, text = `Текст ${id}`): Message {
  return { id, author: "client", at: "2026-01-10T09:12:00+05:00", text };
}

function fullPage(): Message[] {
  return Array.from({ length: 50 }, (_, i) => message(`new${i}`));
}

const mastered = (id: string): Conversation => ({ ...conversation(id), humanMode: true });
const appointment = (serviceName: string) => ({
  id: serviceName,
  start: "2999-01-05T09:00:00+05:00",
  end: "2999-01-05T10:00:00+05:00",
  serviceName,
  status: "confirmed",
});
const failure = () => Response.json({ title: "error" }, { status: 500 });
const never = () => new Promise<Response>(() => {});

function renderView(selected: Conversation | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (next: Conversation | null) => (
    <QueryClientProvider client={client}>
      <ConversationView conversation={next} today="2026-01-10" />
    </QueryClientProvider>
  );
  const { rerender } = render(view(selected));
  return { client, select: (next: Conversation) => rerender(view(next)) };
}

const earlier = () => screen.getByRole("button", { name: MESSAGES_EARLIER });
const scroller = () => screen.getByRole("group", { name: "Сообщения" });
const bot = () => screen.getByRole("button", { name: "Бот" });
const master = () => screen.getByRole("button", { name: "Мастер" });
const pressed = (button: HTMLElement) => button.getAttribute("aria-pressed");
const disabled = (button: HTMLElement) => button.getAttribute("aria-disabled");
const heading = () => screen.getByRole("heading", { level: 2 });
const beforeParams = () =>
  messagesReply.mock.calls.map(([r]) => new URL(r.url).searchParams.get("before"));

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  onlineManager.setOnline(false);
  window.dispatchEvent(new Event("offline"));
}

beforeEach(() => {
  oneReply.mockReset();
  oneReply.mockImplementation(never);
  messagesReply.mockReset();
  messagesReply.mockImplementation(async () => Response.json([message("a")]));
  settingsReply.mockReset();
  settingsReply.mockImplementation(async () => Response.json({ botEnabled: true }));
  patchReply.mockReset();
  patchReply.mockImplementation(async () => Response.json(mastered("a")));
  postReply.mockReset();
  postReply.mockImplementation(never);
  appointmentsReply.mockReset();
  appointmentsReply.mockImplementation(async () => Response.json([]));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe("ConversationView", () => {
  it("asks to pick a conversation and requests nothing", () => {
    renderView(null);
    expect(screen.getByRole("region", { name: "Переписка" })).not.toBeNull();
    expect(screen.getByText(PICK_CONVERSATION)).not.toBeNull();
    expect(oneReply).not.toHaveBeenCalled();
    expect(messagesReply).not.toHaveBeenCalled();
    expect(appointmentsReply).not.toHaveBeenCalled();
  });

  it("shows the client's appointments under the header and changes them with the conversation", async () => {
    appointmentsReply.mockImplementation(async (r) => {
      const client = new URL(r.url).pathname.split("/")[2];
      return Response.json([appointment(`Услуга ${client}`)]);
    });
    const { select } = renderView(conversation("a"));
    const row = await screen.findByText(/Услуга client-a/);
    const block = screen.getByRole("region", { name: "Записи клиента" });
    expect(block.contains(row)).toBe(true);
    expect(block.previousElementSibling?.contains(heading())).toBe(true);

    select(conversation("b"));
    expect(screen.queryByText(/Услуга client-a/)).toBeNull();
    expect(await screen.findByText(/Услуга client-b/)).not.toBeNull();
  });

  it("keeps the messages and the reply when the appointments fail", async () => {
    appointmentsReply.mockImplementation(async () => failure());
    renderView(openWindow("a"));
    expect(await screen.findByText(APPOINTMENTS_LOAD_FAILED)).not.toBeNull();
    expect(await screen.findByText("Текст a")).not.toBeNull();
    type("Жду вас");
    fireEvent.click(sendButton());
    await waitFor(() => expect(postReply).toHaveBeenCalledTimes(1));
  });

  it("lets a low panel scroll down to the reply", () => {
    renderView(conversation("a"));
    const panel = screen.getByRole("region", { name: CONVERSATION_LABEL });
    expect(panel.classList).toContain("overflow-y-auto");
    expect(panel.classList).not.toContain("overflow-hidden");
  });

  it("shows a skeleton, then the messages", async () => {
    renderView(conversation("a"));
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
    expect(await screen.findByText("Текст a")).not.toBeNull();
    expect(scroller().tabIndex).toBe(0);
  });

  it("repeats the phone under the name only when there is a name", () => {
    const { select } = renderView(conversation("a"));
    expect(heading().textContent).toBe("Клиент a");
    expect(screen.getByText("+77010000000 · клиент ещё не писал")).not.toBeNull();

    select(conversation("b", null));
    expect(heading().textContent).toBe("+77010000000");
    expect(screen.getByText("клиент ещё не писал")).not.toBeNull();
  });

  it("starts with the picked row and follows the loaded conversation", async () => {
    let answer: (response: Response) => void = () => {};
    oneReply.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderView(conversation("a"));
    expect(heading().textContent).toBe("Клиент a");

    await waitFor(() => expect(oneReply).toHaveBeenCalled());
    await act(async () => answer(Response.json(conversation("a", "Новое имя"))));
    await waitFor(() => expect(heading().textContent).toBe("Новое имя"));
  });

  it("stays readable when the conversation request fails", async () => {
    oneReply.mockImplementation(async () => failure());
    const { client } = renderView(conversation("a"));
    expect(await screen.findByText("Текст a")).not.toBeNull();
    await waitFor(() =>
      expect(client.getQueryState(queryKeys.conversations.one("a"))?.status).toBe("error"),
    );
    expect(heading().textContent).toBe("Клиент a");
    expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull();
  });

  it("says when there are no messages", async () => {
    messagesReply.mockImplementation(async () => Response.json([]));
    renderView(conversation("a"));
    expect(await screen.findByText(MESSAGES_EMPTY)).not.toBeNull();
  });

  it("offers a retry when the messages fail", async () => {
    messagesReply.mockImplementationOnce(async () => failure());
    renderView(conversation("a"));
    expect(await screen.findByText(MESSAGES_LOAD_FAILED)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("Текст a")).not.toBeNull();
  });

  it("says there is no connection when nothing is loaded", () => {
    goOffline();
    renderView(conversation("a"));
    expect(screen.getByText(MESSAGES_OFFLINE_TEXT)).not.toBeNull();
    expect(messagesReply).not.toHaveBeenCalled();
  });

  it("keeps the messages when a refresh fails", async () => {
    const { client } = renderView(conversation("a"));
    expect(await screen.findByText("Текст a")).not.toBeNull();
    messagesReply.mockImplementation(async () => failure());
    await act(() => client.refetchQueries({ queryKey: queryKeys.conversations.messages("a") }));
    expect(await screen.findByText(MESSAGES_REFRESH_FAILED)).not.toBeNull();
    expect(screen.getByText("Текст a")).not.toBeNull();
  });

  it("loads older messages above and moves focus to the history at its end", async () => {
    messagesReply.mockImplementationOnce(async () => Response.json(fullPage()));
    messagesReply.mockImplementation(async () => Response.json([message("old")]));
    renderView(conversation("a"));
    await screen.findByText("Текст new0");

    // Without this the browser keeps the button in place and the text being read jumps.
    expect(earlier().classList).toContain("no-scroll-anchor");
    earlier().focus();
    fireEvent.click(earlier());
    expect(await screen.findByText("Текст old")).not.toBeNull();
    expect(beforeParams()).toEqual([null, "new49"]);
    expect(screen.getAllByRole("listitem")[0]?.textContent).toContain("Текст old");
    await waitFor(() => expect(document.activeElement).toBe(scroller()));
    expect(screen.queryByRole("button", { name: MESSAGES_EARLIER })).toBeNull();
  });

  it("reports a failed older page and lets it be asked again", async () => {
    messagesReply.mockImplementationOnce(async () => Response.json(fullPage()));
    messagesReply.mockImplementationOnce(async () => failure());
    messagesReply.mockImplementation(async () => Response.json([message("old")]));
    renderView(conversation("a"));
    await screen.findByText("Текст new0");

    fireEvent.click(earlier());
    expect((await screen.findByRole("alert")).textContent).toBe(MESSAGES_MORE_FAILED);
    expect(screen.queryByText(MESSAGES_REFRESH_FAILED)).toBeNull();

    fireEvent.click(earlier());
    expect(await screen.findByText("Текст old")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not load older messages offline", async () => {
    messagesReply.mockImplementation(async () => Response.json(fullPage()));
    renderView(conversation("a"));
    await screen.findByText("Текст new0");

    act(goOffline);
    expect(earlier().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(earlier());
    expect(messagesReply).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Текст new0")).not.toBeNull();
  });

  it("never shows the messages of the previous conversation", async () => {
    const { select } = renderView(conversation("a"));
    await screen.findByText("Текст a");
    messagesReply.mockImplementation(never);

    select(conversation("b"));
    expect(screen.queryByText("Текст a")).toBeNull();
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
  });

  it("shows who answers from the row before the conversation is loaded", () => {
    renderView(mastered("a"));
    expect(pressed(master())).toBe("true");
    expect(disabled(bot())).toBe("false");
  });

  it("shows the requested mode at once and blocks a second request", async () => {
    let answer: (response: Response) => void = () => {};
    patchReply.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderView(conversation("a"));

    master().focus();
    fireEvent.click(master());
    await waitFor(() => expect(disabled(master())).toBe("true"));
    expect(pressed(master())).toBe("true");
    expect(disabled(bot())).toBe("true");
    fireEvent.click(bot());
    fireEvent.click(master());

    oneReply.mockImplementation(async () => Response.json(mastered("a")));
    await waitFor(() => expect(patchReply).toHaveBeenCalled());
    await act(async () => answer(Response.json(mastered("a"))));
    await waitFor(() => expect(disabled(master())).toBe("false"));
    expect(disabled(bot())).toBe("false");
    expect(pressed(master())).toBe("true");
    expect(patchReply).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(master());
  });

  it("goes back after a failure and drops the error after a successful retry", async () => {
    patchReply.mockImplementationOnce(async () => failure());
    renderView(conversation("a"));

    fireEvent.click(master());
    expect((await screen.findByRole("alert")).textContent).toBe(MODE_FAILED);
    expect(pressed(bot())).toBe("true");

    fireEvent.click(master());
    await waitFor(() => expect(pressed(master())).toBe("true"));
    await waitFor(() => expect(disabled(master())).toBe("false"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops the error when a refresh brings the requested mode", async () => {
    patchReply.mockImplementation(async () => failure());
    oneReply.mockImplementation(async () => Response.json(conversation("a")));
    const { client } = renderView(conversation("a"));
    fireEvent.click(master());
    await screen.findByRole("alert");

    oneReply.mockImplementation(async () => Response.json(mastered("a")));
    await act(() => client.refetchQueries({ queryKey: queryKeys.conversations.one("a") }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(pressed(master())).toBe("true");
  });

  it("does not bring the error back when the mode is later switched elsewhere", async () => {
    patchReply.mockImplementation(async () => failure());
    oneReply.mockImplementation(async () => Response.json(conversation("a")));
    const { client } = renderView(conversation("a"));
    const refresh = () =>
      act(() => client.refetchQueries({ queryKey: queryKeys.conversations.one("a") }));
    fireEvent.click(master());
    await screen.findByRole("alert");

    oneReply.mockImplementation(async () => Response.json(mastered("a")));
    await refresh();
    await waitFor(() => expect(pressed(master())).toBe("true"));
    oneReply.mockImplementation(async () => Response.json(conversation("a")));
    await refresh();
    await waitFor(() => expect(pressed(bot())).toBe("true"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not switch offline", () => {
    goOffline();
    renderView(conversation("a"));
    expect(disabled(master())).toBe("true");
    fireEvent.click(master());
    expect(patchReply).not.toHaveBeenCalled();
  });

  it("says the bot is turned off only while the bot is picked", async () => {
    settingsReply.mockImplementation(async () => Response.json({ botEnabled: false }));
    renderView(conversation("a"));
    expect(await screen.findByText(BOT_DISABLED)).not.toBeNull();

    fireEvent.click(master());
    await waitFor(() => expect(screen.queryByText(BOT_DISABLED)).toBeNull());
  });

  it("opens another conversation without the previous error", async () => {
    patchReply.mockImplementation(async () => failure());
    const { select } = renderView(conversation("a"));
    fireEvent.click(master());
    await screen.findByRole("alert");

    select(conversation("b"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(pressed(bot())).toBe("true");
  });
});

const openWindow = (id: string): Conversation => ({
  ...mastered(id),
  windowClosesAt: "2999-01-01T00:00:00Z",
});
const sentMessage: Message = { ...message("sent", "Жду вас"), author: "master" };
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ответ" });
const queryField = () => screen.queryByRole("textbox", { name: "Ответ" });
const sendButton = () => screen.getByRole("button", { name: /^(Отправить|Отправляется)$/ });
const dialog = () => screen.queryByRole("dialog", { name: REPEAT_TITLE });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });

async function typeAndSend(text: string) {
  await screen.findByText("Текст a");
  type(text);
  fireEvent.click(sendButton());
}

describe("ConversationView reply", () => {
  it("sends once, shows the message and hands the conversation to the master", async () => {
    settingsReply.mockImplementation(async () => Response.json({ botEnabled: false }));
    const botMode = { ...openWindow("a"), humanMode: false };
    oneReply.mockImplementationOnce(async () => Response.json(botMode));
    let history = [message("a")];
    messagesReply.mockImplementation(async () => Response.json(history));
    postReply.mockImplementation(async () => {
      history = [sentMessage, ...history];
      return Response.json(sentMessage, { status: 201 });
    });
    const { client } = renderView(botMode);
    await waitFor(() =>
      expect(client.getQueryData(queryKeys.conversations.one("a"))).toBeDefined(),
    );

    await typeAndSend("Жду вас");
    await waitFor(() => expect(field().value).toBe(""));
    expect(await screen.findByText("Жду вас")).not.toBeNull();
    expect(postReply).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(field());
    await waitFor(() => expect(pressed(master())).toBe("true"));
  });

  it("fills in a call back reply and sends it only with the send button", async () => {
    renderView(openWindow("a"));
    await screen.findByText("Текст a");
    fireEvent.click(screen.getByRole("button", { name: "Перезвоню" }));
    expect(field().value).toBe("Перезвоню");
    expect(document.activeElement).toBe(field());
    expect(postReply).not.toHaveBeenCalled();

    fireEvent.click(sendButton());
    await waitFor(() => expect(postReply).toHaveBeenCalledTimes(1));
    expect(await postReply.mock.calls[0]?.[0].json()).toEqual({ text: "Перезвоню" });
  });

  it("scrolls to the newest message when sending", async () => {
    renderView(openWindow("a"));
    await screen.findByText("Текст a");
    scroller().scrollTop = -200;
    type("Жду вас");
    fireEvent.click(sendButton());
    expect(scroller().scrollTop).toBe(0);
    expect(document.activeElement).toBe(field());
  });

  it("does not switch who answers while sending", async () => {
    renderView(openWindow("a"));
    await typeAndSend("Жду вас");
    await waitFor(() => expect(disabled(bot())).toBe("true"));
    fireEvent.click(bot());
    expect(patchReply).not.toHaveBeenCalled();
  });

  it("does not send while who answers is being switched", async () => {
    patchReply.mockImplementation(never);
    renderView(openWindow("a"));
    await screen.findByText("Текст a");
    type("Жду вас");

    fireEvent.click(bot());
    await waitFor(() => expect(disabled(sendButton())).toBe("true"));
    fireEvent.click(sendButton());
    expect(postReply).not.toHaveBeenCalled();
  });

  it("keeps the send lock after leaving and returning during a switch", async () => {
    // With the bot turned off the field stays writable, so only the switch holds the send back.
    settingsReply.mockImplementation(async () => Response.json({ botEnabled: false }));
    let answer: (response: Response) => void = () => {};
    patchReply.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { select } = renderView(openWindow("a"));
    await screen.findByText("Текст a");
    fireEvent.click(bot());
    await waitFor(() => expect(patchReply).toHaveBeenCalled());

    select(openWindow("b"));
    await waitFor(() => expect(disabled(bot())).toBe("false"));

    select(openWindow("a"));
    type("Жду вас");
    expect(pressed(bot())).toBe("true");
    expect(disabled(master())).toBe("true");
    expect(disabled(sendButton())).toBe("true");
    fireEvent.click(sendButton());
    expect(postReply).not.toHaveBeenCalled();

    await act(async () => answer(Response.json({ ...openWindow("a"), humanMode: false })));
    await waitFor(() => expect(disabled(sendButton())).toBe("false"));
  });

  it("asks before repeating a reply with an unknown result", async () => {
    postReply.mockImplementation(async () => Response.json({ title: "error" }, { status: 502 }));
    renderView(openWindow("a"));
    await typeAndSend("Жду вас");
    expect((await screen.findByRole("alert")).textContent).toBe(REPLY_UNKNOWN_TEXT);
    expect(field().value).toBe("Жду вас");

    fireEvent.click(sendButton());
    expect(dialog()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: REPEAT_CANCEL_LABEL }));
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(field()));
    expect(postReply).toHaveBeenCalledTimes(1);

    fireEvent.click(sendButton());
    fireEvent.click(screen.getByRole("button", { name: REPEAT_CONFIRM_LABEL }));
    await waitFor(() => expect(postReply).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(field()));
  });

  it("does not repeat when the connection is lost while asking", async () => {
    postReply.mockImplementation(async () => failure());
    renderView(openWindow("a"));
    await typeAndSend("Жду вас");
    await screen.findByRole("alert");
    fireEvent.click(sendButton());

    act(goOffline);
    fireEvent.click(screen.getByRole("button", { name: REPEAT_CONFIRM_LABEL }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(postReply).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("Жду вас");
  });

  it("explains the window the server has closed", async () => {
    postReply.mockImplementation(async () =>
      Response.json({ code: "REPLY_WINDOW_CLOSED" }, { status: 409 }),
    );
    renderView(openWindow("a"));
    await typeAndSend("Жду вас");
    expect((await screen.findByRole("alert")).textContent).toBe(REPLY_NOT_SENT_TEXT);
    expect(screen.getByText(REPLY_WINDOW_CLOSED_NOTICE)).not.toBeNull();
    expect(queryField()).toBeNull();
    // The focus was in the field, which is gone now.
    expect(document.activeElement).toBe(screen.getByText(REPLY_WINDOW_CLOSED_NOTICE));
  });

  it.each([
    [null, REPLY_NEVER_WROTE_NOTICE],
    ["2020-01-01T00:00:00Z", REPLY_WINDOW_CLOSED_NOTICE],
  ])("has no field when the window ends at %s", async (windowClosesAt, notice) => {
    renderView({ ...mastered("a"), windowClosesAt });
    expect(await screen.findByText(notice)).not.toBeNull();
    expect(queryField()).toBeNull();
  });

  it("lets the master write only when the bot is not answering", async () => {
    renderView({ ...openWindow("a"), humanMode: false });
    await screen.findByText("Текст a");
    expect(field().readOnly).toBe(true);
    expect(screen.getByText(REPLY_BOT_HINT)).not.toBeNull();
    cleanup();

    settingsReply.mockImplementation(async () => Response.json({ botEnabled: false }));
    renderView({ ...openWindow("a"), humanMode: false });
    await screen.findByText("Текст a");
    await waitFor(() => expect(field().readOnly).toBe(false));
    type("Жду вас");
    fireEvent.click(sendButton());
    await waitFor(() => expect(postReply).toHaveBeenCalledTimes(1));
  });

  it("does not send offline", async () => {
    renderView(openWindow("a"));
    await screen.findByText("Текст a");
    type("Жду вас");
    act(goOffline);
    expect(screen.getByText(REPLY_OFFLINE_TEXT)).not.toBeNull();
    fireEvent.click(sendButton());
    expect(postReply).not.toHaveBeenCalled();
  });

  it("has no reply panel until the history is loaded", async () => {
    let answer: (response: Response) => void = () => {};
    messagesReply.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderView(openWindow("a"));
    expect(queryField()).toBeNull();

    await waitFor(() => expect(messagesReply).toHaveBeenCalled());
    await act(async () => answer(failure()));
    expect(await screen.findByText(MESSAGES_LOAD_FAILED)).not.toBeNull();
    expect(queryField()).toBeNull();
    expect(screen.queryByRole("button", { name: "Отправить" })).toBeNull();
  });

  it("keeps a reply in flight to its own conversation", async () => {
    const { select } = renderView(openWindow("a"));
    await typeAndSend("Жду вас");
    await waitFor(() => expect(sendButton().textContent).toBe(SENDING_LABEL));

    select(openWindow("b"));
    await waitFor(() => expect(field().value).toBe(""));
    expect(sendButton().textContent).toBe("Отправить");
    expect(screen.queryByRole("alert")).toBeNull();
    type("Черновик");

    select(openWindow("a"));
    expect(field().value).toBe("Жду вас");
    expect(sendButton().textContent).toBe(SENDING_LABEL);

    select(openWindow("b"));
    expect(field().value).toBe("");
  });

  it("asks for the history once per refresh period", async () => {
    vi.useFakeTimers();
    renderView(openWindow("a"));
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(field()).not.toBeNull();
    expect(messagesReply).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(messagesReply).toHaveBeenCalledTimes(2);
  });
});
