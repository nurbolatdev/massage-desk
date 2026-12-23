import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";

import {
  BOT_DISABLED_TEXT,
  BOT_SILENT_TEXT,
  CHAT_LOAD_ERROR_TEXT,
  QUICK_REPLIES,
  REPEAT_NO,
  REPEAT_TEXT,
  REPEAT_TITLE,
  REPEAT_YES,
  REPLY_BOT_PLACEHOLDER,
  REPLY_FAILED_TEXT,
  REPLY_FIELD_LABEL,
  REPLY_MAX_LENGTH,
  REPLY_OFFLINE_TEXT,
  REPLY_PLACEHOLDER,
  REPLY_UNKNOWN_TEXT,
  REPLY_WINDOW_CLOSED_TEXT,
  SENDING_LABEL,
  SEND_LABEL,
  answersNotice,
  chatHeader,
  chatOfflineText,
  conversationState,
  messageRows,
  windowClosed,
  windowNotice,
} from "./conversationView";
import type { Conversation } from "./conversations";
import type { Message } from "./messages";
import { FORBIDDEN_TEXT } from "./todayState";

const TZ = "Asia/Almaty";
/** Monday, 2 November 2026, 10:00 in the master's zone. */
const NOW = new Date("2026-11-02T05:00:00Z");

const conversation = (overrides: Partial<Conversation> = {}): Conversation => ({
  id: "c1",
  clientId: "cl1",
  clientName: "Гульнара Тлеуова",
  clientPhone: "+77051184021",
  humanMode: false,
  waiting: false,
  windowClosesAt: "2026-11-03T09:00:00+05:00",
  lastMessage: { at: "2026-11-02T08:30:00+05:00", author: "bot", preview: "Здравствуйте!" },
  ...overrides,
});

describe("windowClosed", () => {
  const closingAt = conversation({ windowClosesAt: "2026-11-02T10:00:00+05:00" });

  it("closes exactly at the closing moment", () => {
    expect(windowClosed(closingAt, new Date("2026-11-02T04:59:00Z"))).toBe(false);
    expect(windowClosed(closingAt, NOW)).toBe(true);
    expect(windowClosed(closingAt, new Date("2026-11-02T05:01:00Z"))).toBe(true);
  });

  it("is closed when the client never wrote", () => {
    expect(windowClosed(conversation({ windowClosesAt: null }), NOW)).toBe(true);
  });
});

describe("windowNotice", () => {
  const text = (windowClosesAt: string | null) => {
    const notice = windowNotice(conversation({ windowClosesAt }), NOW);
    return notice === null ? null : `${notice.before}${notice.strong}${notice.after}`;
  };

  it("matches the mockup text", () => {
    expect(text("2026-11-01T10:00:00+05:00")).toBe(
      "Клиент писал больше суток назад. WhatsApp разрешает отправить только готовый шаблон. Когда клиент ответит, можно писать как обычно.",
    );
    expect(windowNotice(conversation({ windowClosesAt: null }), NOW)?.strong).toBe("готовый шаблон");
  });

  it("does not claim that a silent client wrote", () => {
    expect(text(null)).toBe(
      "Клиент ещё не писал вам. WhatsApp разрешает отправить только готовый шаблон. Когда клиент ответит, можно писать как обычно.",
    );
  });

  it("is absent while the window is open", () => {
    expect(text("2026-11-03T09:00:00+05:00")).toBeNull();
  });

  it("explains a refused reply while the window still looks open", () => {
    const open = conversation();
    const closed = conversation({ windowClosesAt: "2026-11-01T10:00:00+05:00" });
    expect(windowNotice(open, NOW, true)).toEqual(windowNotice(closed, NOW));
    expect(windowNotice(open, NOW, false)).toBeNull();
  });
});

describe("reply texts", () => {
  it("matches the mockup", () => {
    expect(QUICK_REPLIES).toEqual(["Здравствуйте! Отвечу лично.", "Перезвоню через 10 минут", "Да, приходите"]);
    expect([REPLY_FIELD_LABEL, REPLY_PLACEHOLDER, REPLY_BOT_PLACEHOLDER, SEND_LABEL]).toEqual([
      "Сообщение",
      "Ваше сообщение",
      "Нажмите «Я», чтобы ответить",
      "Отправить",
    ]);
  });

  it("words the states that have no mockup", () => {
    expect([SENDING_LABEL, REPLY_OFFLINE_TEXT, REPLY_FAILED_TEXT, REPLY_WINDOW_CLOSED_TEXT]).toEqual([
      "Отправляется",
      "Ответить можно, когда телефон подключится к интернету.",
      "Сообщение не отправлено. Попробуйте ещё раз.",
      "Сообщение не отправлено.",
    ]);
    expect(REPLY_UNKNOWN_TEXT).toBe(
      "Неизвестно, дошло ли сообщение. Клиент мог его получить, даже если в переписке его нет. Подождите немного или позвоните.",
    );
    expect([REPEAT_TITLE, REPEAT_YES, REPEAT_NO]).toEqual([
      "Отправить ещё раз?",
      "Да, отправить",
      "Нет, не отправлять",
    ]);
    expect(REPEAT_TEXT).toEqual({
      unknown: "Неизвестно, дошло ли прошлое сообщение. Клиент может получить его дважды.",
      same: "Это сообщение вы уже отправили.",
    });
    expect(REPLY_MAX_LENGTH).toBe(4096);
  });
});

describe("answersNotice", () => {
  it.each([
    [true, true, BOT_SILENT_TEXT],
    [true, false, BOT_SILENT_TEXT],
    [true, undefined, BOT_SILENT_TEXT],
    [false, true, null],
    [false, false, BOT_DISABLED_TEXT],
    [false, undefined, null],
  ])("humanMode %s, botEnabled %s", (humanMode, botEnabled, expected) => {
    expect(answersNotice(humanMode, botEnabled)).toBe(expected);
  });
});

describe("chatOfflineText", () => {
  it("names the time of the saved history when it is known", () => {
    expect(chatOfflineText("09:35")).toBe(
      "Показана переписка, сохранённая в 09:35. Новые сообщения появятся, когда телефон подключится к интернету.",
    );
    expect(chatOfflineText(null)).toBe(
      "Показана сохранённая переписка. Новые сообщения появятся, когда телефон подключится к интернету.",
    );
  });
});

describe("chatHeader", () => {
  const subtitle = (at: string | null, overrides: Partial<Conversation> = {}) =>
    chatHeader(conversation(overrides), at, NOW, TZ).subtitle;
  const PHONE = "+7 705 118 40 21";

  it("shows the name, the phone and the next appointment", () => {
    expect(chatHeader(conversation(), "2026-11-03T09:00:00+05:00", NOW, TZ)).toEqual({
      title: "Гульнара Тлеуова",
      subtitle: `${PHONE} · запись вт, 9:00`,
    });
  });

  it.each([
    ["2026-11-02T15:00:00+05:00", "сегодня, 15:00"],
    ["2026-11-08T09:00:00+05:00", "вс, 9:00"],
    ["2026-11-09T09:00:00+05:00", "9 нояб., 9:00"],
  ])("names the day of %s", (at, expected) => {
    expect(subtitle(at)).toBe(`${PHONE} · запись ${expected}`);
  });

  it("hides a past appointment and a missing one", () => {
    expect(subtitle("2026-11-02T09:00:00+05:00")).toBe(PHONE);
    expect(subtitle(NOW.toISOString())).toBe(PHONE);
    expect(subtitle(null)).toBe(PHONE);
  });

  it("shows the last message instead of the appointment when the window is closed", () => {
    const closed: Partial<Conversation> = {
      windowClosesAt: "2026-09-18T12:00:00+05:00",
      lastMessage: { at: "2026-09-17T12:00:00+05:00", author: "bot", preview: null },
    };
    expect(subtitle("2026-11-03T09:00:00+05:00", closed)).toBe(`${PHONE} · последнее сообщение 17 сент.`);
    expect(subtitle(null, { ...closed, lastMessage: undefined })).toBe(PHONE);
  });

  it("does not repeat the phone of a client without a name", () => {
    const nameless = conversation({ clientName: null });
    expect(chatHeader(nameless, "2026-11-03T09:00:00+05:00", NOW, TZ)).toEqual({
      title: PHONE,
      subtitle: "запись вт, 9:00",
    });
    expect(chatHeader(nameless, null, NOW, TZ).subtitle).toBeNull();
  });

  it("shows only the phone until the time zone is known", () => {
    expect(chatHeader(conversation(), "2026-11-03T09:00:00+05:00", NOW, undefined).subtitle).toBe(PHONE);
  });

  it("counts the day in the master's zone, not in UTC", () => {
    const at = "2026-11-02T20:00:00Z";
    expect(subtitle(at)).toBe(`${PHONE} · запись вт, 1:00`);
    expect(chatHeader(conversation(), at, NOW, "UTC").subtitle).toBe(`${PHONE} · запись сегодня, 20:00`);
  });
});

describe("messageRows", () => {
  const message = (id: string, at: string, overrides: Partial<Message> = {}): Message => ({
    id,
    at,
    author: "client",
    text: "Здравствуйте!",
    ...overrides,
  });
  const rows = (messages: Message[]) => messageRows(messages, NOW, TZ);

  it("names the three authors and reads the time aloud", () => {
    const at = "2026-11-02T09:12:00+05:00";
    const result = rows([
      message("m3", at, { author: "master" }),
      message("m2", at, { author: "bot" }),
      message("m1", at),
    ]);
    expect(result.map((row) => row.authorLabel)).toEqual(["Вы", "Бот", "Клиент"]);
    expect(result[2]).toEqual({
      id: "m1",
      author: "client",
      authorLabel: "Клиент",
      text: "Здравствуйте!",
      noText: false,
      day: "Сегодня",
      label: "Клиент, 09:12: Здравствуйте!",
    });
  });

  it("replaces a missing text and keeps line breaks", () => {
    const at = "2026-11-02T09:12:00+05:00";
    const result = rows([message("m2", at, { text: null }), message("m1", at, { text: "Да\nприду" })]);
    expect(result[0]).toMatchObject({ text: "Сообщение без текста", noText: true });
    expect(result[1]).toMatchObject({ text: "Да\nприду", noText: false });
  });

  it("marks each day once, on its oldest loaded message", () => {
    const result = rows([
      message("m5", "2026-11-02T09:00:00+05:00"),
      message("m4", "2026-11-02T00:30:00+05:00"),
      message("m3", "2026-11-01T23:30:00+05:00"),
      message("m2", "2026-09-17T12:00:00+05:00"),
      message("m1", "2026-09-17T11:00:00+05:00"),
    ]);
    expect(result.map((row) => row.day)).toEqual([null, "Сегодня", "Вчера", null, "17 сентября"]);
  });

  it("keeps the server order for a late message", () => {
    const result = rows([
      message("late", "2026-11-02T08:00:00+05:00"),
      message("earlier", "2026-11-02T09:00:00+05:00"),
    ]);
    expect(result.map((row) => row.id)).toEqual(["late", "earlier"]);
    expect(result.map((row) => row.day)).toEqual([null, "Сегодня"]);
  });

  it("accepts an empty history", () => {
    expect(rows([])).toEqual([]);
  });
});

describe("conversationState", () => {
  const failed = (error: Error) =>
    conversationState({ online: true, hasData: false, error, appointmentsError: error });

  it("words the load error for a chat", () => {
    expect(failed(new Error("boom"))).toMatchObject({
      view: "error",
      errorText: CHAT_LOAD_ERROR_TEXT,
      canRetry: true,
    });
  });

  it("keeps the forbidden text", () => {
    expect(failed(new ApiError("forbidden", { status: 403 }))).toMatchObject({
      errorText: FORBIDDEN_TEXT,
      canRetry: false,
    });
  });
});
