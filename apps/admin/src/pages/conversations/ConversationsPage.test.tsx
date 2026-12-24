// @vitest-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import { SHOW_MORE } from "@/lib/data/clients";
import {
  CONVERSATIONS_EMPTY,
  CONVERSATIONS_LOAD_FAILED,
  CONVERSATIONS_MORE_FAILED,
  CONVERSATIONS_OFFLINE_TITLE,
  CONVERSATIONS_REFRESH_FAILED,
  CONVERSATIONS_REFRESH_MS,
  type Conversation,
  PICK_CONVERSATION,
} from "@/lib/data/conversations";
import { queryKeys } from "@/lib/data/queryKeys";

import { ConversationsPage } from "./ConversationsPage";

const listReply = vi.hoisted(() => vi.fn<(r: Request) => Promise<Response>>());
const summaryReply = vi.hoisted(() => vi.fn<() => Promise<Response>>());
const oneReply = vi.hoisted(() => vi.fn<(id: string) => Promise<Response>>());
const messagesReply = vi.hoisted(() => vi.fn<(id: string) => Promise<Response>>());
const appointmentsReply = vi.hoisted(() => vi.fn<() => Promise<Response>>());

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => {
      const path = new URL(r.url).pathname;
      if (path === "/conversations/summary") return summaryReply();
      if (path === "/settings") {
        return Promise.resolve(Response.json({ timeZone: "Asia/Almaty" }));
      }
      if (path.startsWith("/clients/")) return appointmentsReply();
      const [, , id, part] = path.split("/");
      if (id) return part === "messages" ? messagesReply(id) : oneReply(id);
      return listReply(r);
    },
  }),
  unwrap,
}));

function conversation(id: string, name = `Клиент ${id}`): Conversation {
  return {
    id,
    clientId: `client-${id}`,
    clientName: name,
    clientPhone: "+77010000000",
    humanMode: false,
    waiting: false,
    windowClosesAt: null,
    lastMessage: { at: "2026-01-10T09:12:00+05:00", preview: "Здравствуйте", author: "client" },
  };
}

function fullPage(): Conversation[] {
  return Array.from({ length: 50 }, (_, i) => conversation(`c${i}`));
}

const failure = () => Response.json({ title: "error" }, { status: 500 });

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConversationsPage />
    </QueryClientProvider>,
  );
  return client;
}

function requested(): URLSearchParams[] {
  return listReply.mock.calls.map(([r]) => new URL(r.url).searchParams);
}

const chip = (name: string | RegExp) => screen.getByRole("button", { name });
const more = () => screen.getByRole("button", { name: SHOW_MORE });
const card = () => screen.getByRole("region", { name: "Диалоги" });
const row = (name: string) => within(card()).getByRole("button", { name: new RegExp(name) });
const panel = () => screen.getByRole("region", { name: "Переписка" });
const panelName = () => within(panel()).getByRole("heading", { level: 2 });

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  onlineManager.setOnline(false);
  window.dispatchEvent(new Event("offline"));
}

const scrollIntoView = vi.fn<(options?: boolean | ScrollIntoViewOptions) => void>();

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = scrollIntoView;
  scrollIntoView.mockReset();
  listReply.mockReset();
  listReply.mockImplementation(async () => Response.json([conversation("a")]));
  summaryReply.mockReset();
  summaryReply.mockImplementation(async () => Response.json({ waiting: 2 }));
  appointmentsReply.mockReset();
  appointmentsReply.mockImplementation(async () => Response.json([]));
  oneReply.mockReset();
  oneReply.mockImplementation(async (id) => Response.json(conversation(id)));
  messagesReply.mockReset();
  messagesReply.mockImplementation(async (id) =>
    Response.json([
      {
        id: `message-${id}`,
        author: "client",
        text: `Сообщение ${id}`,
        at: "2026-01-10T09:12:00+05:00",
      },
    ]),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("ConversationsPage", () => {
  it("shows a skeleton, then the list and the waiting count", async () => {
    renderPage();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Диалоги" })).not.toBeNull();
    expect(await screen.findByText("Клиент a")).not.toBeNull();
    expect(await screen.findByRole("button", { name: "Нужна помощь · 2" })).not.toBeNull();
  });

  it("keeps the list when the count fails", async () => {
    summaryReply.mockImplementation(async () => failure());
    renderPage();
    expect(await screen.findByText("Клиент a")).not.toBeNull();
    expect(chip("Нужна помощь")).not.toBeNull();
  });

  it("asks the server to filter and never shows rows of the previous filter", async () => {
    renderPage();
    await screen.findByText("Клиент a");

    listReply.mockImplementation(() => new Promise<Response>(() => {}));
    fireEvent.click(chip(/Нужна помощь/));
    expect(screen.queryByText("Клиент a")).toBeNull();
    await waitFor(() => expect(requested().at(-1)?.get("waiting")).toBe("true"));

    fireEvent.click(chip("Передано"));
    await waitFor(() => expect(requested().at(-1)?.get("humanMode")).toBe("true"));

    fireEvent.click(chip("Все"));
    expect(screen.getByText("Клиент a")).not.toBeNull();
  });

  it("has its own empty text for each filter", async () => {
    listReply.mockImplementation(async () => Response.json([]));
    renderPage();
    expect(await screen.findByText(CONVERSATIONS_EMPTY.all.title)).not.toBeNull();
    fireEvent.click(chip(/Нужна помощь/));
    expect(await screen.findByText(CONVERSATIONS_EMPTY.waiting.text)).not.toBeNull();
    fireEvent.click(chip("Передано"));
    expect(await screen.findByText(CONVERSATIONS_EMPTY.handedOver.title)).not.toBeNull();
  });

  it("shows the load error and retries", async () => {
    listReply.mockResolvedValueOnce(failure());
    renderPage();
    expect(await screen.findByText(CONVERSATIONS_LOAD_FAILED)).not.toBeNull();
    fireEvent.click(chip("Повторить"));
    expect(await screen.findByText("Клиент a")).not.toBeNull();
  });

  it("does not poll while there is nothing to keep on screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    listReply.mockImplementation(async () => failure());
    renderPage();
    await screen.findByText(CONVERSATIONS_LOAD_FAILED);

    await act(() => vi.advanceTimersByTimeAsync(CONVERSATIONS_REFRESH_MS));
    expect(screen.getByText(CONVERSATIONS_LOAD_FAILED)).not.toBeNull();
    expect(listReply).toHaveBeenCalledTimes(1);
  });

  it("says there is no internet when nothing is loaded", async () => {
    goOffline();
    renderPage();
    expect(await screen.findByText(CONVERSATIONS_OFFLINE_TITLE)).not.toBeNull();
    expect(listReply).not.toHaveBeenCalled();
  });

  it("keeps the rows when a refresh fails", async () => {
    const client = renderPage();
    await screen.findByText("Клиент a");
    listReply.mockImplementation(async () => failure());
    await act(() => client.refetchQueries({ queryKey: queryKeys.conversations.list("all") }));
    expect((await screen.findByRole("status")).textContent).toBe(CONVERSATIONS_REFRESH_FAILED);
    expect(screen.getByText("Клиент a")).not.toBeNull();
  });

  it("loads more without duplicates and moves focus to the card at the end", async () => {
    listReply.mockResolvedValueOnce(Response.json(fullPage()));
    listReply.mockResolvedValueOnce(
      Response.json([conversation("c49"), conversation("last", "Последний")]),
    );
    renderPage();
    await screen.findByText("Клиент c0");
    more().focus();
    fireEvent.click(more());
    expect(await screen.findByText("Последний")).not.toBeNull();
    expect(requested()[1]?.get("offset")).toBe("50");
    expect(screen.getAllByRole("listitem")).toHaveLength(51);
    await waitFor(() => expect(document.activeElement).toBe(card()));
  });

  it("explains a failed next page and lets it be retried", async () => {
    listReply.mockResolvedValueOnce(Response.json(fullPage()));
    listReply.mockResolvedValueOnce(failure());
    renderPage();
    await screen.findByText("Клиент c0");
    fireEvent.click(more());
    expect((await screen.findByRole("alert")).textContent).toBe(CONVERSATIONS_MORE_FAILED);
    expect(screen.queryByText(CONVERSATIONS_REFRESH_FAILED)).toBeNull();

    listReply.mockResolvedValueOnce(Response.json([conversation("last", "Последний")]));
    fireEvent.click(more());
    expect(await screen.findByText("Последний")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says nothing about refreshing while the list is being fetched again", async () => {
    listReply.mockResolvedValueOnce(Response.json(fullPage()));
    listReply.mockResolvedValueOnce(failure());
    const client = renderPage();
    await screen.findByText("Клиент c0");
    fireEvent.click(more());
    await screen.findByRole("alert");

    listReply.mockImplementation(() => new Promise<Response>(() => {}));
    act(() => {
      void client.refetchQueries({ queryKey: queryKeys.conversations.list("all") });
    });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.queryByText(CONVERSATIONS_REFRESH_FAILED)).toBeNull();
  });

  it("does not load more offline", async () => {
    listReply.mockResolvedValueOnce(Response.json(fullPage()));
    renderPage();
    await screen.findByText("Клиент c0");
    act(() => goOffline());
    expect(more().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(more());
    expect(listReply).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Клиент c0")).not.toBeNull();
  });

  it("leaves focus on the chip when the filter changes while loading more", async () => {
    let finish: (response: Response) => void = () => {};
    listReply.mockResolvedValueOnce(Response.json(fullPage()));
    listReply.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    renderPage();
    await screen.findByText("Клиент c0");
    fireEvent.click(more());
    await waitFor(() => expect(listReply).toHaveBeenCalledTimes(2));

    chip("Передано").focus();
    fireEvent.click(chip("Передано"));
    await act(async () => finish(Response.json([])));
    expect(document.activeElement).toBe(chip("Передано"));
  });

  it("asks to pick a conversation until a row is pressed", async () => {
    renderPage();
    await screen.findByText("Клиент a");

    expect(within(panel()).getByText(PICK_CONVERSATION)).not.toBeNull();
    expect(row("Клиент a").getAttribute("aria-current")).toBeNull();
    expect(oneReply).not.toHaveBeenCalled();
    expect(messagesReply).not.toHaveBeenCalled();
  });

  it("opens the pressed conversation, marks the row and focuses the name", async () => {
    listReply.mockImplementation(async () =>
      Response.json([conversation("a"), conversation("b")]),
    );
    renderPage();
    await screen.findByText("Клиент a");

    fireEvent.click(row("Клиент a"));
    expect(document.activeElement).toBe(panelName());
    expect(panelName().textContent).toBe("Клиент a");
    expect(row("Клиент a").getAttribute("aria-current")).toBe("true");
    expect(await within(panel()).findByText("Сообщение a")).not.toBeNull();

    fireEvent.click(row("Клиент b"));
    expect(document.activeElement).toBe(panelName());
    expect(panelName().textContent).toBe("Клиент b");
    expect(row("Клиент a").getAttribute("aria-current")).toBeNull();
    expect(row("Клиент b").getAttribute("aria-current")).toBe("true");
    expect(await within(panel()).findByText("Сообщение b")).not.toBeNull();
    expect(within(panel()).queryByText("Сообщение a")).toBeNull();
  });

  it("shows the conversation again when its row is pressed once more", async () => {
    renderPage();
    await screen.findByText("Клиент a");
    fireEvent.click(row("Клиент a"));
    await within(panel()).findByText("Сообщение a");
    expect(scrollIntoView.mock.contexts).toEqual([panel()]);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });

    row("Клиент a").focus();
    fireEvent.click(row("Клиент a"));
    expect(document.activeElement).toBe(panelName());
    expect(scrollIntoView.mock.contexts).toEqual([panel(), panel()]);
  });

  it("keeps the conversation open when the filter drops its row", async () => {
    renderPage();
    await screen.findByText("Клиент a");
    fireEvent.click(row("Клиент a"));
    await within(panel()).findByText("Сообщение a");

    listReply.mockImplementation(async () => Response.json([]));
    fireEvent.click(chip("Передано"));
    expect(await screen.findByText(CONVERSATIONS_EMPTY.handedOver.title)).not.toBeNull();
    expect(panelName().textContent).toBe("Клиент a");
    expect(within(panel()).getByText("Сообщение a")).not.toBeNull();
  });

  it("keeps the conversation open when a refresh no longer has its row", async () => {
    const client = renderPage();
    await screen.findByText("Клиент a");
    fireEvent.click(row("Клиент a"));
    await within(panel()).findByText("Сообщение a");

    listReply.mockImplementation(async () => Response.json([conversation("b")]));
    await act(() => client.refetchQueries({ queryKey: queryKeys.conversations.list("all") }));
    expect(await screen.findByText("Клиент b")).not.toBeNull();
    expect(panelName().textContent).toBe("Клиент a");
    expect(within(panel()).getByText("Сообщение a")).not.toBeNull();
  });

  it.each([
    ["an empty list", async () => Response.json([]), CONVERSATIONS_EMPTY.all.title],
    ["a failed load", async () => failure(), CONVERSATIONS_LOAD_FAILED],
  ])("has no panel for %s with nothing picked", async (_, reply, title) => {
    listReply.mockImplementation(reply);
    renderPage();
    expect(screen.queryByText(PICK_CONVERSATION)).toBeNull();
    expect(await screen.findByText(title)).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Переписка" })).toBeNull();
    expect(screen.queryByText(PICK_CONVERSATION)).toBeNull();
  });

  it("updates the row and the count after switching who answers", async () => {
    renderPage();
    await screen.findByText("Клиент a");
    fireEvent.click(row("Клиент a"));
    await within(panel()).findByText("Сообщение a");

    const handedOver = { ...conversation("a"), humanMode: true };
    listReply.mockImplementation(async () => Response.json([handedOver]));
    oneReply.mockImplementation(async () => Response.json(handedOver));
    const lists = listReply.mock.calls.length;
    const counts = summaryReply.mock.calls.length;
    fireEvent.click(within(panel()).getByRole("button", { name: "Мастер" }));

    expect(await within(card()).findByText("Передано мастеру")).not.toBeNull();
    expect(listReply.mock.calls.length).toBeGreaterThan(lists);
    await waitFor(() => expect(summaryReply.mock.calls.length).toBeGreaterThan(counts));
    expect(panelName().textContent).toBe("Клиент a");
    expect(within(panel()).getByText("Сообщение a")).not.toBeNull();
  });
});
