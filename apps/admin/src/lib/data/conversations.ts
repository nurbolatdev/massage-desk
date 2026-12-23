import type { components } from "@massage-desk/api-types";
import { nextDay } from "@massage-desk/shared";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { formatDayMonthAbbr } from "@/lib/format";

type Api = ReturnType<typeof createApi>;

export type Conversation = components["schemas"]["ConversationResponse"];
export type ConversationsSummary = components["schemas"]["ConversationsSummaryResponse"];
export type ConversationFilter = "all" | "waiting" | "handedOver";
export type ConversationTag = "help" | "master" | "bot";

export const CONVERSATIONS_PAGE_SIZE = 50;
export const CONVERSATIONS_REFRESH_MS = 30_000;

export const CONVERSATIONS_TITLE = "Диалоги";
export const CONVERSATION_LIST_LABEL = "Список диалогов";
export const CONVERSATION_FILTER_LABEL = "Фильтр";
export const CONVERSATIONS_OFFLINE_TITLE = "Нет интернета";
export const CONVERSATIONS_OFFLINE_TEXT = "Диалоги появятся, когда связь вернётся.";
export const CONVERSATIONS_LOAD_FAILED = "Не удалось загрузить диалоги";
export const CONVERSATIONS_REFRESH_FAILED =
  "Не удалось обновить диалоги. Список может быть устаревшим.";
export const CONVERSATIONS_MORE_FAILED =
  "Не удалось загрузить следующие диалоги. Нажмите «Показать ещё», чтобы попробовать снова.";
export const NO_TEXT_PREVIEW = "Сообщение без текста";
export const YESTERDAY_LABEL = "вчера";

export const TAG_LABEL: Record<ConversationTag, string> = {
  help: "Нужна помощь",
  master: "Передано мастеру",
  bot: "Бот",
};

export const CONVERSATIONS_EMPTY: Record<ConversationFilter, { title: string; text: string }> = {
  all: {
    title: "Диалогов пока нет",
    text: "Когда клиент напишет в WhatsApp, переписка появится здесь.",
  },
  waiting: {
    title: "Всё в порядке",
    text: "Бот справляется сам — никто не ждёт ответа мастера.",
  },
  handedOver: {
    title: "Переданных диалогов нет",
    text: "Здесь будут диалоги, в которых отвечает мастер.",
  },
};

export function fetchConversations(
  api: Api,
  filter: ConversationFilter,
  offset: number,
): Promise<Conversation[]> {
  return unwrap(
    api.GET("/conversations", {
      params: {
        query: {
          ...(filter === "waiting" ? { waiting: true } : {}),
          ...(filter === "handedOver" ? { humanMode: true } : {}),
          limit: CONVERSATIONS_PAGE_SIZE,
          offset,
        },
      },
    }),
  );
}

export function fetchConversationsSummary(api: Api): Promise<ConversationsSummary> {
  return unwrap(api.GET("/conversations/summary"));
}

/** Next offset for `useInfiniteQuery`, or `undefined` when the last page is short. */
export function nextConversationsOffset(
  last: readonly Conversation[],
  pages: readonly (readonly Conversation[])[],
): number | undefined {
  if (last.length < CONVERSATIONS_PAGE_SIZE) return undefined;
  return pages.reduce((sum, page) => sum + page.length, 0);
}

export function conversationFilters(
  waiting: number | undefined,
): readonly { value: ConversationFilter; label: string }[] {
  const count = waiting ? ` · ${waiting}` : "";
  return [
    { value: "all", label: "Все" },
    { value: "waiting", label: `${TAG_LABEL.help}${count}` },
    { value: "handedOver", label: "Передано" },
  ];
}

/** Waiting for the master matters more than who answers. */
export function conversationTag({
  waiting,
  humanMode,
}: Pick<Conversation, "waiting" | "humanMode">): ConversationTag {
  if (waiting) return "help";
  return humanMode ? "master" : "bot";
}

/** `at` already carries the master's offset; `today` is the master's current day, when known. */
export function conversationTime(at: string, today: string | undefined): string {
  const day = at.slice(0, 10);
  if (day === today) return at.slice(11, 16);
  if (today !== undefined && nextDay(day) === today) return YESTERDAY_LABEL;
  return formatDayMonthAbbr(day);
}

/** `null` when the conversation has no messages. */
export function messagePreview({ lastMessage }: Pick<Conversation, "lastMessage">): string | null {
  if (lastMessage === undefined) return null;
  return lastMessage.preview ?? NO_TEXT_PREVIEW;
}
