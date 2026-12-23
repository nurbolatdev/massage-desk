import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";

import {
  QUICK_FAILED_TEXT,
  QUICK_WINDOW_CLOSED_TEXT,
  REPLY_FAILED_TEXT,
  REPLY_UNKNOWN_TEXT,
  REPLY_WINDOW_CLOSED_TEXT,
} from "./conversationView";
import type { Conversation } from "./conversations";
import type { Message } from "./messages";
import {
  isHistoryFresh,
  REPLY_HISTORY_FRESH_MS,
  repeatRisk,
  replyFieldText,
  replyNotice,
  replyNotices,
  replyOutcome,
  sendRisk,
  windowRefused,
} from "./reply";
import type { ReplyAttempt, ReplyOutcome, ReplyState } from "./reply";

const TEXT = "Да, приходите";
const CLOSES_AT = "2026-11-03T09:00:00+05:00";

const message = (id: string, author: Message["author"], text = TEXT): Message => ({
  id,
  author,
  text,
  at: "2026-11-02T09:00:00+05:00",
});

const attempt = (overrides: Partial<ReplyAttempt> = {}): ReplyAttempt => ({
  text: TEXT,
  quick: false,
  windowClosesAt: CLOSES_AT,
  after: "old",
  freshHistory: true,
  ...overrides,
});

const pending: ReplyState = { status: "pending", error: null, variables: attempt() };
const succeeded: ReplyState = { status: "success", error: null, variables: attempt() };
const failedWith = (error: Error, overrides: Partial<ReplyAttempt> = {}): ReplyState => ({
  status: "error",
  error,
  variables: attempt(overrides),
});
const network = (overrides: Partial<ReplyAttempt> = {}) => failedWith(new ApiError("network"), overrides);

const OLD = message("old", "client", "Можно завтра?");

describe("replyOutcome", () => {
  it("follows the state of the sending", () => {
    expect(replyOutcome(undefined, [OLD])).toBe("none");
    expect(replyOutcome({ status: "idle", error: null, variables: undefined }, [OLD])).toBe("none");
    expect(replyOutcome(pending, [OLD])).toBe("sending");
    expect(replyOutcome(succeeded, [OLD])).toBe("sent");
  });

  it.each<[string, Error, ReplyOutcome]>([
    ["409 window", new ApiError("problem", { status: 409, code: "REPLY_WINDOW_CLOSED" }), "windowClosed"],
    ["409 without a code", new ApiError("server", { status: 409 }), "failed"],
    ["400", new ApiError("server", { status: 400 }), "failed"],
    ["403", new ApiError("forbidden", { status: 403 }), "failed"],
    ["404", new ApiError("server", { status: 404 }), "failed"],
    ["500", new ApiError("server", { status: 500 }), "unknown"],
    ["502", new ApiError("server", { status: 502 }), "unknown"],
    ["503", new ApiError("server", { status: 503 }), "unknown"],
    ["no answer", new ApiError("network"), "unknown"],
    ["any other error", new Error("boom"), "unknown"],
  ])("reads %s", (_, error, expected) => {
    expect(replyOutcome(failedWith(error), [OLD])).toBe(expected);
  });

  it("is sent once the reply shows up above the starting point", () => {
    const own = message("new", "master");
    expect(replyOutcome(network(), [own, OLD])).toBe("sent");
    expect(replyOutcome(network(), [message("later", "client", "Спасибо"), own, OLD])).toBe("sent");
    expect(replyOutcome(network({ after: null }), [own])).toBe("sent");
  });

  it.each<[string, Message[] | undefined]>([
    ["the same text is older", [OLD, message("earlier", "master")]],
    ["it is from the bot", [message("new", "bot"), OLD]],
    ["it is from the client", [message("new", "client"), OLD]],
    ["the text differs", [message("new", "master", "Нет"), OLD]],
    ["the starting point is not loaded", [message("new", "master")]],
    ["there is no history", undefined],
  ])("stays unknown when %s", (_, messages) => {
    expect(replyOutcome(network(), messages)).toBe("unknown");
  });
});

describe("replyOutcome with an outdated history", () => {
  it("does not take a matching message for the reply", () => {
    const messages = [message("new", "master"), OLD];
    expect(replyOutcome(network({ freshHistory: false }), messages)).toBe("unknown");
  });
});

describe("isHistoryFresh", () => {
  const state = { dataUpdatedAt: 1000, fetchStatus: "idle", isInvalidated: false } as const;

  it("accepts a history loaded recently", () => {
    expect(isHistoryFresh(state, 1000 + REPLY_HISTORY_FRESH_MS)).toBe(true);
  });

  it("rejects an old, refreshing, invalidated or missing history", () => {
    expect(isHistoryFresh(state, 1001 + REPLY_HISTORY_FRESH_MS)).toBe(false);
    expect(isHistoryFresh({ ...state, fetchStatus: "fetching" }, 1000)).toBe(false);
    expect(isHistoryFresh({ ...state, fetchStatus: "paused" }, 1000)).toBe(false);
    expect(isHistoryFresh({ ...state, isInvalidated: true }, 1000)).toBe(false);
    expect(isHistoryFresh(undefined, 1000)).toBe(false);
  });
});

describe("sendRisk", () => {
  const other = (state: ReplyState): ReplyState => ({ ...state, variables: attempt({ text: "Другой текст" }) });

  it.each<[string, ReplyState]>([
    ["sent", other(succeeded)],
    ["failed", other(failedWith(new ApiError("server", { status: 400 })))],
  ])("asks about an unknown reply after a later one is %s", (_, later) => {
    expect(sendRisk(TEXT, false, [network(), later], [OLD])).toBe("unknown");
  });

  const refused = failedWith(new ApiError("server", { status: 400 }));

  it("asks about an unknown reply even after a retry of it is refused", () => {
    expect(sendRisk(TEXT, false, [network(), refused, other(succeeded)], [OLD])).toBe("unknown");
  });

  it("does not ask once a later send of the same text succeeds", () => {
    expect(sendRisk(TEXT, false, [network(), succeeded, other(succeeded)], [OLD])).toBeNull();
  });

  it("does not ask once the reply is found in the history", () => {
    const messages = [message("later", "client", "Ок"), message("new", "master"), OLD];
    expect(sendRisk(TEXT, false, [network(), other(succeeded)], messages)).toBeNull();
  });
});

describe("sendRisk for a corrected text", () => {
  const corrected = "Да, приходите к пяти";
  const quickSent: ReplyState = { ...succeeded, variables: attempt({ text: "Перезвоню", quick: true }) };

  it("asks about typed text while the last typed reply is unknown, even after a quick one", () => {
    expect(sendRisk(corrected, false, [network(), quickSent], [OLD])).toBe("unknown");
  });

  it("asks after a repeat of the unknown reply is refused", () => {
    const refused = failedWith(new ApiError("server", { status: 400 }));
    expect(sendRisk(corrected, false, [network(), refused], [OLD])).toBe("unknown");
  });

  it("does not ask once a later typed reply succeeds", () => {
    expect(sendRisk(corrected, false, [network(), succeeded], [OLD])).toBeNull();
  });

  it("does not ask about a quick reply with another text", () => {
    expect(sendRisk(corrected, true, [network(), quickSent], [OLD])).toBeNull();
  });
});

describe("replyNotices", () => {
  it.each<[ReplyOutcome, boolean, string | null]>([
    ["sent", false, null],
    ["unknown", false, null],
    ["failed", false, QUICK_FAILED_TEXT],
    ["failed", true, QUICK_WINDOW_CLOSED_TEXT],
    ["windowClosed", true, QUICK_WINDOW_CLOSED_TEXT],
  ])("keeps the warning of an unknown typed reply after a later one is %s", (outcome, closed, refusalNotice) => {
    expect(replyNotices(outcome, "unknown", closed)).toEqual({ notice: REPLY_UNKNOWN_TEXT, refusalNotice });
  });

  it("says nothing while sending", () => {
    expect(replyNotices("sending", "unknown")).toEqual({ notice: null, refusalNotice: null });
  });

  it.each<[ReplyOutcome, boolean, string]>([
    ["failed", false, REPLY_FAILED_TEXT],
    ["failed", true, REPLY_WINDOW_CLOSED_TEXT],
    ["windowClosed", true, REPLY_WINDOW_CLOSED_TEXT],
  ])("words a typed repeat that is %s as a typed reply", (outcome, closed, refusalNotice) => {
    expect(replyNotices(outcome, "unknown", closed, true)).toEqual({ notice: REPLY_UNKNOWN_TEXT, refusalNotice });
  });

  it("words only the last reply otherwise", () => {
    expect(replyNotices("failed", "sent")).toEqual({ notice: REPLY_FAILED_TEXT, refusalNotice: null });
  });
});

describe("replyNotice", () => {
  it.each<[ReplyOutcome, string | null]>([
    ["none", null],
    ["sending", null],
    ["sent", null],
    ["failed", REPLY_FAILED_TEXT],
    ["windowClosed", REPLY_WINDOW_CLOSED_TEXT],
    ["unknown", REPLY_UNKNOWN_TEXT],
  ])("words %s", (outcome, expected) => {
    expect(replyNotice(outcome)).toBe(expected);
  });

  it.each<[ReplyOutcome, string | null]>([
    ["none", null],
    ["sending", null],
    ["sent", null],
    ["failed", REPLY_WINDOW_CLOSED_TEXT],
    ["windowClosed", REPLY_WINDOW_CLOSED_TEXT],
    ["unknown", REPLY_UNKNOWN_TEXT],
  ])("words %s when the window is closed", (outcome, expected) => {
    expect(replyNotice(outcome, true)).toBe(expected);
  });
});

describe("repeatRisk", () => {
  it("asks about any text while the last reply is unknown", () => {
    expect(repeatRisk(TEXT, [OLD], "unknown")).toBe("unknown");
    expect(repeatRisk("Другой текст", [], "unknown")).toBe("unknown");
  });

  it("asks when the newest message is the same reply of the master", () => {
    const own = message("new", "master");
    expect(repeatRisk(TEXT, [own, OLD], "sent")).toBe("same");
    expect(repeatRisk("Другой текст", [own, OLD], "sent")).toBeNull();
    expect(repeatRisk(TEXT, [message("new", "bot"), OLD], "none")).toBeNull();
    expect(repeatRisk(TEXT, [message("later", "client", "Ок"), own, OLD], "sent")).toBeNull();
    expect(repeatRisk(TEXT, undefined, "none")).toBeNull();
  });
});

describe("replyFieldText", () => {
  it("prefers the draft, even an empty one", () => {
    expect(replyFieldText("Набрано", network(), "unknown")).toBe("Набрано");
    expect(replyFieldText("", network(), "unknown")).toBe("");
  });

  it.each<ReplyOutcome>(["sending", "failed", "unknown", "windowClosed"])("keeps the text while %s", (outcome) => {
    expect(replyFieldText(null, network(), outcome)).toBe(TEXT);
  });

  it("is empty after success, for a quick reply and before any sending", () => {
    expect(replyFieldText(null, succeeded, "sent")).toBe("");
    expect(replyFieldText(null, network({ quick: true }), "unknown")).toBe("");
    expect(replyFieldText(null, undefined, "none")).toBe("");
  });
});

describe("windowRefused", () => {
  const conversation = (windowClosesAt: string | null): Conversation => ({
    id: "c1",
    clientId: "cl1",
    clientName: null,
    clientPhone: "+77051184021",
    humanMode: true,
    waiting: false,
    windowClosesAt,
  });
  const refused = failedWith(new ApiError("problem", { status: 409, code: "REPLY_WINDOW_CLOSED" }));

  it("lasts until the client writes again", () => {
    expect(windowRefused(refused, "windowClosed", conversation(CLOSES_AT))).toBe(true);
    expect(windowRefused(refused, "windowClosed", conversation("2026-11-04T09:00:00+05:00"))).toBe(false);
  });

  it("needs a refusal and a loaded conversation", () => {
    expect(windowRefused(network(), "unknown", conversation(CLOSES_AT))).toBe(false);
    expect(windowRefused(refused, "windowClosed", undefined)).toBe(false);
  });
});
