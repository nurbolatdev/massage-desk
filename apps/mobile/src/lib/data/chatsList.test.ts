import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";
import { NBSP } from "@/lib/format";

import {
  CHATS_LOAD_ERROR_TEXT,
  NO_TEXT_MESSAGE,
  chatRow,
  chatTime,
  chatsListState,
  chatsOfflineText,
  helpFilterLabel,
} from "./chatsList";
import type { Conversation } from "./conversations";
import { FORBIDDEN_TEXT } from "./todayState";

const TZ = "Asia/Almaty";
const NOW = new Date("2026-11-02T05:00:00Z");

const conversation = (overrides: Partial<Conversation> = {}): Conversation => ({
  id: "c1",
  clientId: "cl1",
  clientName: "Айгуль Сапарова",
  clientPhone: "+77774102209",
  humanMode: false,
  waiting: false,
  windowClosesAt: null,
  lastMessage: { at: "2026-11-02T08:30:00+05:00", author: "bot", preview: "Напоминаю: сегодня в 10:00" },
  ...overrides,
});

const message = (author: "client" | "bot" | "master", preview: string | null) => ({
  lastMessage: { at: "2026-11-02T08:30:00+05:00", author, preview },
});

describe("chatTime", () => {
  it("shows the time today", () => {
    expect(chatTime(new Date("2026-11-02T04:12:00Z"), NOW, TZ)).toBe("09:12");
  });

  it("says yesterday", () => {
    expect(chatTime(new Date("2026-11-01T05:00:00Z"), NOW, TZ)).toBe("вчера");
  });

  it("names the date before that", () => {
    expect(chatTime(new Date("2026-10-30T05:00:00Z"), NOW, TZ)).toBe("30 окт.");
  });

  it("counts the day in the master's zone, not in UTC", () => {
    const at = new Date("2026-11-01T20:00:00Z");
    expect(chatTime(at, NOW, TZ)).toBe("01:00");
    expect(chatTime(at, NOW, "UTC")).toBe("вчера");
  });
});

describe("chatRow", () => {
  const row = (overrides: Partial<Conversation> = {}) => chatRow(conversation(overrides), NOW, TZ);

  it("marks a bot message", () => {
    expect(row()).toEqual({
      id: "c1",
      title: "Айгуль Сапарова",
      avatar: "АС",
      time: "08:30",
      author: "Бот",
      text: "Напоминаю: сегодня в 10:00",
      quoted: "Напоминаю: сегодня в 10:00",
      label: "Айгуль Сапарова, 08:30, Бот: Напоминаю: сегодня в 10:00",
    });
  });

  it("marks the master's message as «Вы»", () => {
    const view = row(message("master", "Хорошо, жду в 16:00"));
    expect(view.author).toBe("Вы");
    expect(view.quoted).toBe("Хорошо, жду в 16:00");
  });

  it("quotes a client message and gives it no author", () => {
    const view = row(message("client", "Можно на дом?"));
    expect(view.author).toBeNull();
    expect(view.text).toBe("Можно на дом?");
    expect(view.quoted).toBe("«Можно на дом?»");
    expect(view.label).toBe("Айгуль Сапарова, 08:30, Можно на дом?");
  });

  it("says a message has no text, without quotes", () => {
    const view = row(message("client", null));
    expect(view.text).toBe(NO_TEXT_MESSAGE);
    expect(view.quoted).toBe(NO_TEXT_MESSAGE);
  });

  it("has no empty parts without a last message", () => {
    const view = row({ lastMessage: undefined });
    expect(view).toMatchObject({ time: null, author: null, text: null, quoted: null, label: "Айгуль Сапарова" });
  });

  it("uses the phone for a client without a name", () => {
    const view = row({ clientName: null });
    expect(view.title).toBe(["+7", "777", "410", "22", "09"].join(NBSP));
    expect(view.avatar).toBe("+7");
  });

  it("has no avatar letters for a foreign number without a name", () => {
    const view = row({ clientName: null, clientPhone: "+998901234567" });
    expect(view.title).toBe("+998901234567");
    expect(view.avatar).toBe("");
  });

  it("treats a name of spaces as no name", () => {
    const view = row({ clientName: "   " });
    expect(view.avatar).toBe("+7");
    expect(view.title).toBe(["+7", "777", "410", "22", "09"].join(NBSP));
  });

  it("keeps the preview on one line", () => {
    expect(row(message("bot", "Добрый день!\n\nЖдём вас")).text).toBe("Добрый день! Ждём вас");
  });
});

describe("helpFilterLabel", () => {
  it("adds the number only when someone waits", () => {
    expect(helpFilterLabel(0)).toBe("Нужна помощь");
    expect(helpFilterLabel(2)).toBe("Нужна помощь · 2");
  });
});

describe("chatsOfflineText", () => {
  it("names the saving time when it is known", () => {
    expect(chatsOfflineText("09:35")).toBe(
      "Показаны чаты, сохранённые в 09:35. Новые сообщения появятся, когда телефон подключится к интернету.",
    );
    expect(chatsOfflineText(null)).toBe(
      "Показаны сохранённые чаты. Новые сообщения появятся, когда телефон подключится к интернету.",
    );
  });
});

describe("chatsListState", () => {
  const base = { online: true, hasData: false, error: null, appointmentsError: null };

  it("uses the chats text for a load error", () => {
    const state = chatsListState({ ...base, error: new Error("boom") });
    expect(state.errorText).toBe(CHATS_LOAD_ERROR_TEXT);
    expect(state.canRetry).toBe(true);
  });

  it("keeps the forbidden text and no retry", () => {
    const state = chatsListState({ ...base, error: new ApiError("forbidden", { status: 403 }) });
    expect(state.errorText).toBe(FORBIDDEN_TEXT);
    expect(state.canRetry).toBe(false);
  });
});
