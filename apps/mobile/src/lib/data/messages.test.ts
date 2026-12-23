import { describe, expect, it, jest } from "@jest/globals";

import { createApi } from "@/lib/api/client";

import type { Message } from "./messages";
import { fetchMessages, nextMessagesCursor, toMessages } from "./messages";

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
