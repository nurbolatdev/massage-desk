import type { components } from "@massage-desk/api-types";
import type { InfiniteData } from "@tanstack/react-query";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

export type Message = components["schemas"]["MessageResponse"];

export const MESSAGES_PAGE_SIZE = 50;
/** The server waits for WhatsApp up to 20 seconds and may take about a minute to wake up. */
export const REPLY_TIMEOUT_MS = 90_000;

type Api = ReturnType<typeof createApi>;

/**
 * One page of a chat history (GET /conversations/{id}/messages), newest first.
 * The first page has `before: null`: the persisted cache is JSON, which has no `undefined`.
 */
export function fetchMessages(api: Api, id: string, before: string | null): Promise<Message[]> {
  return unwrap(
    api.GET("/conversations/{id}/messages", {
      params: { path: { id }, query: { limit: MESSAGES_PAGE_SIZE, before: before ?? undefined } },
    }),
  );
}

/** Id of the oldest loaded message, or `undefined` when the last page is short. */
export function nextMessagesCursor(last: readonly Message[]): string | undefined {
  if (last.length < MESSAGES_PAGE_SIZE) return undefined;
  return last[last.length - 1]?.id;
}

/** All pages in the server's order, newest first. Not sorted by `at`: a late message may be older. */
export function toMessages(data: InfiniteData<Message[], string | null>): Message[] {
  return data.pages.flat();
}

/**
 * Sends a reply as the master (POST /conversations/{id}/messages), exactly once.
 * Android sets no network timeout, so the wait is limited here.
 */
export async function sendMessage(api: Api, id: string, text: string): Promise<Message> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A race, not only the signal: waiting for the access token does not listen to it.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError("network"));
    }, REPLY_TIMEOUT_MS);
  });
  const sent = unwrap(
    api.POST("/conversations/{id}/messages", {
      params: { path: { id } },
      body: { text },
      signal: controller.signal,
    }),
  );
  try {
    return await Promise.race([sent, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The loaded history with `message` on top, or the same object when it is already there. */
export function withMessage(
  data: InfiniteData<Message[], string | null>,
  message: Message,
): InfiniteData<Message[], string | null> {
  if (data.pages.some((page) => page.some((row) => row.id === message.id))) return data;
  const [first = [], ...rest] = data.pages;
  return { ...data, pages: [[message, ...first], ...rest] };
}
