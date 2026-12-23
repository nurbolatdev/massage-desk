import type { components } from "@massage-desk/api-types";
import type { InfiniteData } from "@tanstack/react-query";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

export type Conversation = components["schemas"]["ConversationResponse"];

export const CONVERSATIONS_PAGE_SIZE = 50;

type Api = ReturnType<typeof createApi>;

/** One page of chats (GET /conversations): the waiting ones come first, then the newest. */
export function fetchConversations(api: Api, offset: number): Promise<Conversation[]> {
  return unwrap(
    api.GET("/conversations", { params: { query: { limit: CONVERSATIONS_PAGE_SIZE, offset } } }),
  );
}

export function fetchConversation(api: Api, id: string): Promise<Conversation> {
  return unwrap(api.GET("/conversations/{id}", { params: { path: { id } } }));
}

/** Switches who answers the chat: the master (`true`) or the bot. */
export function updateHumanMode(api: Api, id: string, humanMode: boolean): Promise<Conversation> {
  return unwrap(
    api.PATCH("/conversations/{id}", { params: { path: { id } }, body: { humanMode } }),
  );
}

/** The API answered 404 for this conversation id. */
export function isConversationNotFound(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 404 && error.code === "CONVERSATION_NOT_FOUND"
  );
}

/** Offset of the next page, or `undefined` when the last page is short. */
export function nextConversationsOffset(
  last: readonly Conversation[],
  pages: readonly (readonly Conversation[])[],
): number | undefined {
  if (last.length < CONVERSATIONS_PAGE_SIZE) return undefined;
  return pages.reduce((sum, page) => sum + page.length, 0);
}

/** One row per chat in first-seen order: a new message can move a chat onto the next page too. */
export function toConversations(data: InfiniteData<Conversation[]>): Conversation[] {
  const byId = new Map<string, Conversation>();
  for (const page of data.pages) {
    for (const row of page) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  }
  return [...byId.values()];
}
