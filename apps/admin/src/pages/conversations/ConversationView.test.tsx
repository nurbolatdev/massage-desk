// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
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
} from "@/lib/data/conversations";
import { queryKeys } from "@/lib/data/queryKeys";

import { ConversationView } from "./ConversationView";

const oneReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const messagesReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const settingsReply = vi.hoisted(() => vi.fn<() => Promise<Response>>());
const patchReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => {
      const path = new URL(r.url).pathname;
      if (path === "/settings") return settingsReply();
      if (r.method === "PATCH") return patchReply(r);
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
});

afterEach(() => {
  cleanup();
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
  });

  it("shows a skeleton, then the messages", async () => {
    renderView(conversation("a"));
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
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
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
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
