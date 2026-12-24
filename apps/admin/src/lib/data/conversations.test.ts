import { describe, expect, it } from "vitest";

import {
  BOT_DISABLED,
  botDisabledNotice,
  type Conversation,
  conversationFilters,
  conversationSubtitle,
  conversationTag,
  conversationTime,
  type Message,
  messagePreview,
  messageRows,
  nextConversationsOffset,
  nextMessagesCursor,
  windowText,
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

function message(id: string, at: string, over: Partial<Message> = {}): Message {
  return { id, author: "client", text: id, at, ...over };
}

describe("nextMessagesCursor", () => {
  it("takes the id of the oldest message only from a full page", () => {
    const full = Array.from({ length: 50 }, (_, i) => message(`m${i}`, "2026-11-04T10:00:00+05:00"));
    expect(nextMessagesCursor(full)).toBe("m49");
    expect(nextMessagesCursor(full.slice(1))).toBeUndefined();
    expect(nextMessagesCursor([])).toBeUndefined();
  });
});

describe("messageRows", () => {
  const ids = (pages: Message[][]) => messageRows(pages, "2026-11-04").map((row) => row.id);

  it("turns the pages from old to new and drops a repeated id", () => {
    const at = "2026-11-04T10:00:00+05:00";
    expect(
      ids([
        [message("m4", at), message("m3", at)],
        [message("m3", at), message("m2", at), message("m1", at)],
      ]),
    ).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("keeps the server order when the times are not in order", () => {
    expect(
      ids([
        [
          message("late", "2026-11-04T10:00:00+05:00"),
          message("reply", "2026-11-04T10:05:00+05:00"),
        ],
      ]),
    ).toEqual(["reply", "late"]);
  });

  it("describes the author, the time and the text", () => {
    const at = "2026-11-04T09:05:00+05:00";
    const rows = messageRows(
      [
        [
          message("m3", at, { author: "master" }),
          message("m2", at, { author: "bot" }),
          message("m1", at, { text: null }),
        ],
      ],
      "2026-11-04",
    );
    expect(rows.map((row) => row.authorLabel)).toEqual(["Клиент", "Бот", "Мастер"]);
    expect(rows.map((row) => row.time)).toEqual(["09:05", "09:05", "09:05"]);
    expect(rows.map((row) => row.text)).toEqual(["Сообщение без текста", "m2", "m3"]);
  });

  it("marks only a message that was reported as not delivered", () => {
    const at = "2026-11-04T09:05:00+05:00";
    const rows = messageRows(
      [
        [
          message("m3", at, { author: "bot" }),
          message("m2", at, { author: "bot", deliveryFailed: false }),
          message("m1", at, { author: "bot", deliveryFailed: true }),
        ],
      ],
      "2026-11-04",
    );
    expect(rows.map((row) => row.notDelivered)).toEqual([true, false, false]);
  });

  it("marks each day once", () => {
    const pages = [
      [
        message("m4", "2026-11-01T11:00:00+05:00"),
        message("m3", "2026-11-01T10:00:00+05:00"),
        message("m2", "2026-10-31T23:50:00+05:00"),
        message("m1", "2026-10-08T10:00:00+05:00"),
      ],
    ];
    const days = (today: string | undefined) => messageRows(pages, today).map((row) => row.day);
    expect(days("2026-11-01")).toEqual(["8 октября", "Вчера", "Сегодня", null]);
    expect(days(undefined)).toEqual(["8 октября", "31 октября", "1 ноября", null]);
  });
});

describe("windowText", () => {
  const now = new Date("2026-11-04T10:00:00+05:00");

  it.each([
    [null, "клиент ещё не писал"],
    ["2026-11-04T09:59:00+05:00", "окно WhatsApp закрыто"],
    ["2026-11-04T10:00:00+05:00", "окно WhatsApp закрыто"],
    ["2026-11-05T07:59:00+05:00", "окно WhatsApp открыто ещё 21\u00a0ч"],
    ["2026-11-04T11:00:00+05:00", "окно WhatsApp открыто ещё 1\u00a0ч"],
    ["2026-11-04T10:40:00+05:00", "окно WhatsApp открыто ещё 40\u00a0мин"],
    ["2026-11-04T10:00:30+05:00", "окно WhatsApp открыто ещё 1\u00a0мин"],
  ])("for %s says %s", (closesAt, text) => {
    expect(windowText(closesAt, now)).toBe(text);
  });
});

describe("conversationSubtitle", () => {
  const now = new Date("2026-11-04T10:00:00+05:00");

  it("puts the phone before the window only when there is a name", () => {
    expect(conversationSubtitle(conversation, now)).toBe("+77012345678 · клиент ещё не писал");
    expect(conversationSubtitle({ ...conversation, clientName: " " }, now)).toBe(
      "клиент ещё не писал",
    );
    expect(conversationSubtitle({ ...conversation, clientName: null }, now)).toBe(
      "клиент ещё не писал",
    );
  });
});

describe("botDisabledNotice", () => {
  it.each<[boolean, boolean | undefined, string | null]>([
    [false, true, null],
    [false, false, BOT_DISABLED],
    [false, undefined, null],
    [true, false, null],
  ])("for humanMode %s and botEnabled %s gives %s", (humanMode, botEnabled, notice) => {
    expect(botDisabledNotice(humanMode, botEnabled)).toBe(notice);
  });
});
