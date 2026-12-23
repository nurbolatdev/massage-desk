import { describe, expect, it } from "vitest";

import {
  type Conversation,
  conversationFilters,
  conversationTag,
  conversationTime,
  messagePreview,
  nextConversationsOffset,
} from "./conversations";

const conversation: Conversation = {
  id: "c1",
  clientId: "k1",
  clientName: "Айгуль",
  clientPhone: "+77012345678",
  humanMode: false,
  waiting: false,
  windowClosesAt: null,
};

function page(length: number): Conversation[] {
  return Array.from({ length }, (_, i) => ({ ...conversation, id: `c${i}` }));
}

describe("nextConversationsOffset", () => {
  it("asks for the next page only after a full one", () => {
    expect(nextConversationsOffset(page(50), [page(50)])).toBe(50);
    expect(nextConversationsOffset(page(50), [page(50), page(50)])).toBe(100);
    expect(nextConversationsOffset(page(10), [page(50), page(10)])).toBeUndefined();
    expect(nextConversationsOffset([], [[]])).toBeUndefined();
  });
});

describe("conversationFilters", () => {
  const labels = (waiting: number | undefined) => conversationFilters(waiting).map((f) => f.label);

  it("shows the number of waiting conversations only when there are some", () => {
    expect(labels(undefined)).toEqual(["Все", "Нужна помощь", "Передано"]);
    expect(labels(0)).toEqual(["Все", "Нужна помощь", "Передано"]);
    expect(labels(2)).toEqual(["Все", "Нужна помощь · 2", "Передано"]);
    expect(conversationFilters(2).map((f) => f.value)).toEqual(["all", "waiting", "handedOver"]);
  });
});

describe("conversationTag", () => {
  it.each([
    [false, false, "bot"],
    [false, true, "master"],
    [true, false, "help"],
    [true, true, "help"],
  ])("waiting=%s, humanMode=%s gives %s", (waiting, humanMode, tag) => {
    expect(conversationTag({ waiting, humanMode })).toBe(tag);
  });
});

describe("conversationTime", () => {
  it("shows the clock today", () => {
    expect(conversationTime("2026-11-04T09:12:00+05:00", "2026-11-04")).toBe("09:12");
  });

  it("says yesterday, also across a month boundary", () => {
    expect(conversationTime("2026-11-03T23:50:00+05:00", "2026-11-04")).toBe("вчера");
    expect(conversationTime("2026-10-31T10:00:00+05:00", "2026-11-01")).toBe("вчера");
  });

  it("shows the date for older messages or when today is unknown", () => {
    expect(conversationTime("2026-11-03T10:00:00+05:00", "2026-11-10")).toBe("3 нояб.");
    expect(conversationTime("2026-11-03T10:00:00+05:00", undefined)).toBe("3 нояб.");
  });
});

describe("messagePreview", () => {
  const at = "2026-11-03T10:00:00+05:00";

  it("returns the text, a placeholder, or nothing", () => {
    expect(
      messagePreview({ lastMessage: { author: "client", preview: "Здравствуйте", at } }),
    ).toBe("Здравствуйте");
    expect(messagePreview({ lastMessage: { author: "client", preview: null, at } })).toBe(
      "Сообщение без текста",
    );
    expect(messagePreview(conversation)).toBeNull();
  });
});
