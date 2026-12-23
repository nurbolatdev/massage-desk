import type { components } from "@massage-desk/api-types";
import type { InfiniteData } from "@tanstack/react-query";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";

export type Message = components["schemas"]["MessageResponse"];

export const MESSAGES_PAGE_SIZE = 50;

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
