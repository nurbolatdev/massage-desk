import type { InfiniteData } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApi } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

import type { Message } from "./conversations";
import {
  isHistoryFresh,
  needsConfirmation,
  REPLY_FAILED_TEXT,
  REPLY_HISTORY_FRESH_MS,
  REPLY_NEVER_WROTE_NOTICE,
  REPLY_NOT_SENT_TEXT,
  REPLY_TIMEOUT_MS,
  REPLY_UNKNOWN_TEXT,
  REPLY_WINDOW_CLOSED_NOTICE,
  type ReplyAttempt,
  replyFieldText,
  replyNotices,
  type ReplyOutcome,
  replyOutcome,
  type ReplyState,
  sendReply,
  windowClosedNotice,
  windowRefused,
  withMessage,
} from "./reply";

const TEXT = "Да, приходите";
const CLOSES_AT = "2026-11-03T09:00:00+05:00";

const message = (id: string, author: Message["author"] = "client", text = TEXT): Message => ({
  id,
  author,
  text,
  at: "2026-11-02T09:00:00+05:00",
});

const attempt = (overrides: Partial<ReplyAttempt> = {}): ReplyAttempt => ({
  text: TEXT,
  windowClosesAt: CLOSES_AT,
  after: "old",
  freshHistory: true,
  ...overrides,
});

const pending: ReplyState = { status: "pending", error: null, variables: attempt() };
const succeeded = (overrides: Partial<ReplyAttempt> = {}): ReplyState => ({
  status: "success",
  error: null,
  variables: attempt(overrides),
});
const failedWith = (error: Error, overrides: Partial<ReplyAttempt> = {}): ReplyState => ({
  status: "error",
  error,
  variables: attempt(overrides),
});
const network = (overrides: Partial<ReplyAttempt> = {}) => failedWith(new ApiError("network"), overrides);
const refused = (overrides: Partial<ReplyAttempt> = {}) =>
  failedWith(new ApiError("server", { status: 400 }), overrides);
const closedByServer = failedWith(new ApiError("problem", { status: 409, code: "REPLY_WINDOW_CLOSED" }));

const OLD = message("old", "client", "Можно завтра?");

function apiWith(respond: (request: Request) => Promise<Response>) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(respond);
  const api = createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: vi.fn(),
    fetch,
  });
  return { api, fetch };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("sendReply", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("posts the text and returns the new message", async () => {
    const created = message("m1", "master");
    const { api, fetch } = apiWith(async () => json(201, created));

    await expect(sendReply(api, "c1", TEXT)).resolves.toEqual(created);

    const request = fetch.mock.calls[0]?.[0];
    expect(request?.method).toBe("POST");
    expect(new URL(request?.url ?? "").pathname).toBe("/conversations/c1/messages");
    await expect(request?.text()).resolves.toBe(JSON.stringify({ text: TEXT }));
  });

  it("keeps the code of a closed reply window and does not repeat", async () => {
    const { api, fetch } = apiWith(async () => json(409, { code: "REPLY_WINDOW_CLOSED" }));

    await expect(sendReply(api, "c1", TEXT)).rejects.toMatchObject({ code: "REPLY_WINDOW_CLOSED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the status of a 502 and does not repeat", async () => {
    const { api, fetch } = apiWith(async () => json(502, { code: "MESSAGE_NOT_SENT" }));

    await expect(sendReply(api, "c1", TEXT)).rejects.toMatchObject({ status: 502 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after the timeout and aborts the request", async () => {
    vi.useFakeTimers();
    const { api, fetch } = apiWith(() => new Promise<Response>(() => {}));
    const settled = vi.fn();
    const failure = sendReply(api, "c1", TEXT).catch((e: unknown) => e);
    void failure.then(settled);

    await vi.advanceTimersByTimeAsync(REPLY_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    const error = await failure;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "network" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });

  it("leaves no timer behind after an answer", async () => {
    vi.useFakeTimers();
    const { api } = apiWith(async () => json(201, message("m1")));
    await sendReply(api, "c1", TEXT);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("withMessage", () => {
  const data: InfiniteData<Message[], string | undefined> = {
    pages: [[message("c"), message("b")], [message("a")]],
    pageParams: [undefined, "b"],
  };

  it("puts a new message first and keeps the rest", () => {
    const next = withMessage(data, message("d"));
    expect(next.pages.map((rows) => rows.map((row) => row.id))).toEqual([["d", "c", "b"], ["a"]]);
    expect(next.pageParams).toEqual([undefined, "b"]);
    expect(next.pages[1]).toBe(data.pages[1]);
    expect(data.pages[0]?.map((row) => row.id)).toEqual(["c", "b"]);
  });

  it("returns the same object when the message is on a later page", () => {
    expect(withMessage(data, message("a"))).toBe(data);
  });
});

describe("isHistoryFresh", () => {
  const state = { dataUpdatedAt: 1000, isInvalidated: false };

  it("accepts a history loaded recently", () => {
    expect(isHistoryFresh(state, 1000 + REPLY_HISTORY_FRESH_MS)).toBe(true);
  });

  it("rejects an old, invalidated or missing history", () => {
    expect(isHistoryFresh(state, 1001 + REPLY_HISTORY_FRESH_MS)).toBe(false);
    expect(isHistoryFresh({ ...state, isInvalidated: true }, 1000)).toBe(false);
    expect(isHistoryFresh(undefined, 1000)).toBe(false);
  });
});

describe("replyOutcome", () => {
  it("follows the state of the sending", () => {
    expect(replyOutcome(undefined, [OLD])).toBe("none");
    expect(replyOutcome({ status: "idle", error: null, variables: undefined }, [OLD])).toBe("none");
    expect(replyOutcome(pending, [OLD])).toBe("sending");
    expect(replyOutcome(succeeded(), [OLD])).toBe("sent");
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

  it("does not trust a match when the history was outdated", () => {
    expect(replyOutcome(network({ freshHistory: false }), [message("new", "master"), OLD])).toBe("unknown");
  });
});

describe("needsConfirmation", () => {
  const OTHER = "Другой текст";

  it("asks about any text after an unknown reply", () => {
    expect(needsConfirmation(TEXT, [network()], [OLD])).toBe(true);
    expect(needsConfirmation(OTHER, [network()], [OLD])).toBe(true);
  });

  it("keeps asking after a retry is refused", () => {
    expect(needsConfirmation(TEXT, [network(), refused()], [OLD])).toBe(true);
    expect(needsConfirmation(OTHER, [network(), refused()], [OLD])).toBe(true);
  });

  it("asks about an unknown text after another one is delivered", () => {
    const attempts = [network(), succeeded({ text: OTHER })];
    expect(needsConfirmation(TEXT, attempts, [OLD])).toBe(true);
    expect(needsConfirmation("Третий", attempts, [OLD])).toBe(false);
  });

  it("does not ask once the reply is found in the history", () => {
    const messages = [message("new", "master"), OLD];
    expect(needsConfirmation(TEXT, [network()], messages)).toBe(false);
    expect(needsConfirmation(OTHER, [network()], messages)).toBe(false);
  });

  it("does not ask once a repeat succeeds", () => {
    expect(needsConfirmation(TEXT, [network(), succeeded()], [OLD])).toBe(false);
    expect(needsConfirmation(OTHER, [network(), succeeded()], [OLD])).toBe(false);
  });

  it("does not ask after a refusal or before any sending", () => {
    expect(needsConfirmation(TEXT, [refused()], [OLD])).toBe(false);
    expect(needsConfirmation(TEXT, [], [OLD])).toBe(false);
  });
});

describe("replyNotices", () => {
  it("keeps the warning next to a later refusal", () => {
    expect(replyNotices([network(), refused()], [OLD], false)).toEqual([REPLY_UNKNOWN_TEXT, REPLY_FAILED_TEXT]);
    expect(replyNotices([network(), closedByServer], [OLD], true)).toEqual([REPLY_UNKNOWN_TEXT, REPLY_NOT_SENT_TEXT]);
  });

  it("does not offer to retry when the window is closed", () => {
    expect(replyNotices([refused()], [OLD], false)).toEqual([REPLY_FAILED_TEXT]);
    expect(replyNotices([refused()], [OLD], true)).toEqual([REPLY_NOT_SENT_TEXT]);
    expect(replyNotices([closedByServer], [OLD], false)).toEqual([REPLY_NOT_SENT_TEXT]);
  });

  it("says nothing while sending, after success or before any sending", () => {
    expect(replyNotices([network(), pending], [OLD], false)).toEqual([]);
    expect(replyNotices([network(), succeeded()], [OLD], false)).toEqual([]);
    expect(replyNotices([], [OLD], false)).toEqual([]);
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

  it("is empty after success and before any sending", () => {
    expect(replyFieldText(null, succeeded(), "sent")).toBe("");
    expect(replyFieldText(null, undefined, "none")).toBe("");
  });
});

describe("the 24-hour window", () => {
  const now = new Date(CLOSES_AT);
  const later = "2026-11-03T09:00:01+05:00";

  it("words why the master cannot write", () => {
    expect(windowClosedNotice(null, now, false)).toBe(REPLY_NEVER_WROTE_NOTICE);
    expect(windowClosedNotice("2026-11-02T09:00:00+05:00", now, false)).toBe(REPLY_WINDOW_CLOSED_NOTICE);
    expect(windowClosedNotice(CLOSES_AT, now, false)).toBe(REPLY_WINDOW_CLOSED_NOTICE);
    expect(windowClosedNotice(later, now, false)).toBeNull();
    expect(windowClosedNotice(later, now, true)).toBe(REPLY_WINDOW_CLOSED_NOTICE);
  });

  it("stays refused until the client writes again", () => {
    expect(windowRefused(closedByServer, "windowClosed", CLOSES_AT)).toBe(true);
    expect(windowRefused(closedByServer, "windowClosed", later)).toBe(false);
    expect(windowRefused(network(), "unknown", CLOSES_AT)).toBe(false);
    expect(windowRefused(undefined, "none", CLOSES_AT)).toBe(false);
  });
});
