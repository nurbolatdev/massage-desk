import { describe, expect, it, jest } from "@jest/globals";

import { createApi } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

import type { Message } from "./messages";
import {
  fetchMessages,
  nextMessagesCursor,
  REPLY_TIMEOUT_MS,
  sendMessage,
  toMessages,
  withMessage,
} from "./messages";

function message(id: string, at = "2026-11-02T10:00:00+05:00"): Message {
  return { id, at, author: "client", text: "Здравствуйте" };
}

function page(size: number): Message[] {
  return Array.from({ length: size }, (_, i) => message(String(i)));
}

async function requestedUrl(before: string | null): Promise<URL> {
  const fetch = jest.fn<(request: Request) => Promise<Response>>(async () => new Response("[]"));
  const api = createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: jest.fn(),
    fetch,
  });
  await fetchMessages(api, "c1", before);
  return new URL(fetch.mock.calls[0]?.[0].url ?? "");
}

describe("fetchMessages", () => {
  it("asks for the newest page without a cursor", async () => {
    const url = await requestedUrl(null);
    expect(url.pathname).toBe("/conversations/c1/messages");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(url.searchParams.has("before")).toBe(false);
  });

  it("passes the cursor", async () => {
    const url = await requestedUrl("m7");
    expect(url.searchParams.get("before")).toBe("m7");
  });
});

describe("nextMessagesCursor", () => {
  it("is the id of the last message after a full page", () => {
    expect(nextMessagesCursor(page(50))).toBe("49");
  });

  it("is undefined after a short or empty page", () => {
    expect(nextMessagesCursor([])).toBeUndefined();
    expect(nextMessagesCursor(page(49))).toBeUndefined();
  });
});

describe("toMessages", () => {
  it("joins the pages in the server's order, even when `at` is out of order", () => {
    const rows = toMessages({
      pages: [
        [message("c", "2026-11-02T10:05:00+05:00"), message("b", "2026-11-02T09:00:00+05:00")],
        [message("a", "2026-11-02T09:30:00+05:00")],
      ],
      pageParams: [null, "b"],
    });
    expect(rows.map((row) => row.id)).toEqual(["c", "b", "a"]);
  });
});

function apiWith(respond: (request: Request) => Promise<Response>) {
  const fetch = jest.fn<(request: Request) => Promise<Response>>(respond);
  const api = createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: jest.fn(),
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

describe("sendMessage", () => {
  it("posts the text and returns the new message", async () => {
    const created: Message = { ...message("m1"), author: "master" };
    const { api, fetch } = apiWith(async () => json(201, created));

    await expect(sendMessage(api, "c1", "Да, приходите")).resolves.toEqual(created);

    const request = fetch.mock.calls[0]?.[0];
    expect(request?.method).toBe("POST");
    expect(new URL(request?.url ?? "").pathname).toBe("/conversations/c1/messages");
    await expect(request?.text()).resolves.toBe(JSON.stringify({ text: "Да, приходите" }));
  });

  it("keeps the code of a closed reply window and does not repeat", async () => {
    const { api, fetch } = apiWith(async () => json(409, { code: "REPLY_WINDOW_CLOSED" }));

    await expect(sendMessage(api, "c1", "Да")).rejects.toMatchObject({ code: "REPLY_WINDOW_CLOSED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the status of a 502 and does not repeat", async () => {
    const { api, fetch } = apiWith(async () => json(502, { code: "MESSAGE_NOT_SENT" }));

    await expect(sendMessage(api, "c1", "Да")).rejects.toMatchObject({ status: 502 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after the timeout and aborts the request", async () => {
    jest.useFakeTimers();
    try {
      const { api, fetch } = apiWith(() => new Promise<Response>(() => {}));
      const settled = jest.fn();
      const failure = sendMessage(api, "c1", "Да").catch((e: unknown) => e);
      void failure.then(settled);

      await jest.advanceTimersByTimeAsync(REPLY_TIMEOUT_MS - 1);
      expect(settled).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);

      const error = await failure;
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ kind: "network" });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch.mock.calls[0]?.[0].signal.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("leaves no timer behind after an answer", async () => {
    jest.useFakeTimers();
    try {
      const { api } = apiWith(async () => json(201, message("m1")));
      await sendMessage(api, "c1", "Да");
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("withMessage", () => {
  const data = {
    pages: [[message("c"), message("b")], [message("a")]],
    pageParams: [null, "b"],
  };

  it("puts a new message first and keeps the rest", () => {
    const next = withMessage(data, message("d"));
    expect(next.pages.map((rows) => rows.map((row) => row.id))).toEqual([["d", "c", "b"], ["a"]]);
    expect(next.pageParams).toEqual([null, "b"]);
    expect(data.pages[0]?.map((row) => row.id)).toEqual(["c", "b"]);
  });

  it("returns the same object when the message is on a later page", () => {
    expect(withMessage(data, message("a"))).toBe(data);
  });
});
