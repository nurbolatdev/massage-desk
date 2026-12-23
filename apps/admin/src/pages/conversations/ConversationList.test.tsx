// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { Conversation } from "@/lib/data/conversations";

import { ConversationList } from "./ConversationList";

afterEach(cleanup);

const TODAY = "2026-11-03";

function conversation(over: Partial<Conversation> = {}): Conversation {
  return {
    id: "c1",
    clientId: "k1",
    clientName: "Айгуль Сапарова",
    clientPhone: "+77012345678",
    humanMode: false,
    waiting: false,
    windowClosesAt: null,
    lastMessage: {
      at: "2026-11-03T08:30:00+05:00",
      author: "bot",
      preview: "Напоминаю: сегодня в 10:00",
    },
    ...over,
  };
}

function renderRows(...conversations: Conversation[]) {
  render(
    <ConversationList
      conversations={conversations}
      today={TODAY}
      selectedId={null}
      onSelect={() => {}}
    />,
  );
  return within(screen.getByRole("list", { name: "Список диалогов" })).getAllByRole("listitem");
}

describe("ConversationList", () => {
  it("keeps the order of the conversations", () => {
    const rows = renderRows(
      conversation({ id: "c2", clientName: "Марат" }),
      conversation({ id: "c1", clientName: "Айгуль" }),
    );

    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("Марат")).toBeTruthy();
    expect(within(rows[1]!).getByText("Айгуль")).toBeTruthy();
  });

  it("shows the name, the time, the preview and the tag", () => {
    const [row] = renderRows(conversation());

    expect(within(row!).getByText("Айгуль Сапарова")).toBeTruthy();
    expect(within(row!).getByText("08:30")).toBeTruthy();
    expect(within(row!).getByText("Напоминаю: сегодня в 10:00")).toBeTruthy();
    expect(within(row!).getByText("Бот")).toBeTruthy();
    expect(within(row!).getByText("АС")).toBeTruthy();
  });

  it("marks who waits for help and who is handed over to the master", () => {
    const [waiting, handedOver] = renderRows(
      conversation({ id: "c1", waiting: true, humanMode: true }),
      conversation({ id: "c2", humanMode: true }),
    );

    expect(within(waiting!).getByText("Нужна помощь")).toBeTruthy();
    expect(within(handedOver!).getByText("Передано мастеру")).toBeTruthy();
  });

  it("shows the phone and the person icon for a client without a name", () => {
    const [row] = renderRows(conversation({ clientName: null }));

    expect(within(row!).getByText("+77012345678")).toBeTruthy();
    expect(row!.querySelector("svg")).toBeTruthy();
  });

  it("says when the last message has no text", () => {
    const [row] = renderRows(
      conversation({
        lastMessage: { at: "2026-11-02T18:00:00+05:00", author: "client", preview: null },
      }),
    );

    expect(within(row!).getByText("Сообщение без текста")).toBeTruthy();
    expect(within(row!).getByText("вчера")).toBeTruthy();
  });

  it("shows neither time nor preview without messages", () => {
    const [row] = renderRows(conversation({ lastMessage: undefined }));

    expect(row!.textContent).toBe("АСАйгуль СапароваБот");
  });

  it("highlights the avatar only of those who wait", () => {
    const [waiting, handedOver] = renderRows(
      conversation({ id: "c1", waiting: true }),
      conversation({ id: "c2", humanMode: true }),
    );

    expect(within(waiting!).getByText("АС").classList.contains("bg-accent")).toBe(true);
    expect(within(handedOver!).getByText("АС").classList.contains("bg-accent")).toBe(false);
  });

  it("offers each row as a button that gives its conversation", () => {
    const first = conversation({ id: "c1" });
    const second = conversation({ id: "c2", clientName: "Марат" });
    const onSelect = vi.fn();
    render(
      <ConversationList
        conversations={[first, second]}
        today={TODAY}
        selectedId="c2"
        onSelect={onSelect}
      />,
    );
    const buttons = screen.getAllByRole("button");

    expect(buttons).toHaveLength(2);
    expect(buttons[0]!.getAttribute("aria-current")).toBeNull();
    expect(buttons[1]!.getAttribute("aria-current")).toBe("true");
    fireEvent.click(buttons[0]!);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(first);
  });
});
