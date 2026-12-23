// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { type Message, messageRows } from "@/lib/data/conversations";

import { MessageList } from "./MessageList";

function message(id: string, author: Message["author"], at: string, text: string): Message {
  return { id, author, at, text };
}

// Newest first, as the server sends them.
const page: Message[] = [
  message("third", "master", "2026-01-10T09:20:00+05:00", "Жду вас"),
  message("second", "bot", "2026-01-10T09:13:00+05:00", "Здравствуйте!\n<b>Во вторник</b>"),
  message("first", "client", "2026-01-09T18:05:00+05:00", "Можно записаться?"),
];

function renderList() {
  render(<MessageList rows={messageRows([page], "2026-01-10")} />);
  return within(screen.getByRole("list", { name: "Сообщения" })).getAllByRole("listitem");
}

afterEach(cleanup);

describe("MessageList", () => {
  it("lists messages from the oldest to the newest", () => {
    const items = renderList();
    expect(items.map((item) => item.lastElementChild?.textContent)).toEqual([
      "Можно записаться?",
      "Здравствуйте!\n<b>Во вторник</b>",
      "Жду вас",
    ]);
  });

  it("puts the client on the left and the replies on the right, each in its own colour", () => {
    const [client, bot, master] = renderList();
    expect(client?.classList.contains("items-start")).toBe(true);
    expect(bot?.classList.contains("items-end")).toBe(true);
    expect(master?.classList.contains("items-end")).toBe(true);
    expect(client?.lastElementChild?.classList.contains("bg-surface")).toBe(true);
    expect(bot?.lastElementChild?.classList.contains("bg-primary-soft")).toBe(true);
    expect(master?.lastElementChild?.classList.contains("bg-primary")).toBe(true);
    expect(master?.lastElementChild?.classList.contains("text-surface")).toBe(true);
  });

  it("names the author and leaves the time to screen readers", () => {
    renderList();
    const time = screen.getByText(", 18:05");
    expect(time.classList.contains("sr-only")).toBe(true);
    expect(time.parentElement?.textContent).toBe("Клиент, 18:05");
    expect(screen.getByText("Бот", { exact: false })).not.toBeNull();
    expect(screen.getByText("Мастер", { exact: false })).not.toBeNull();
  });

  it("marks each day once", () => {
    renderList();
    expect(screen.getAllByText("Вчера")).toHaveLength(1);
    expect(screen.getAllByText("Сегодня")).toHaveLength(1);
  });

  it("shows markup as text and keeps line breaks", () => {
    const [, bot] = renderList();
    expect(document.querySelector("b")).toBeNull();
    expect(bot?.lastElementChild?.classList.contains("whitespace-pre-wrap")).toBe(true);
  });
});
