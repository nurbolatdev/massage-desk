import type { components } from "@massage-desk/api-types";
import { nextDay } from "@massage-desk/shared";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { formatDayMonth, formatDayMonthAbbr, NBSP } from "@/lib/format";

import { hasName, uniqueById } from "./clients";

type Api = ReturnType<typeof createApi>;

export type Conversation = components["schemas"]["ConversationResponse"];
export type ConversationsSummary = components["schemas"]["ConversationsSummaryResponse"];
export type ConversationFilter = "all" | "waiting" | "handedOver";
export type ConversationTag = "help" | "master" | "bot";
export type Message = components["schemas"]["MessageResponse"];

export const CONVERSATIONS_PAGE_SIZE = 50;
export const CONVERSATIONS_REFRESH_MS = 30_000;
export const MESSAGES_PAGE_SIZE = 50;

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

export const CONVERSATION_LABEL = "Переписка";
export const PICK_CONVERSATION = "Нажмите на диалог в списке — здесь появится переписка.";
export const WINDOW_OPEN_PREFIX = "окно WhatsApp открыто ещё";
export const WINDOW_CLOSED = "окно WhatsApp закрыто";
export const CLIENT_NEVER_WROTE = "клиент ещё не писал";
export const MESSAGES_LABEL = "Сообщения";
export const MESSAGES_EMPTY = "Сообщений пока нет";
export const MESSAGE_NOT_DELIVERED = "Не доставлено: клиент не получил это сообщение.";
export const MESSAGES_EARLIER = "Показать раньше";
export const MESSAGES_TODAY = "Сегодня";
export const MESSAGES_YESTERDAY = "Вчера";
export const MESSAGES_OFFLINE_TEXT = "Переписка появится, когда связь вернётся.";
export const MESSAGES_LOAD_FAILED = "Не удалось загрузить переписку";
export const MESSAGES_REFRESH_FAILED =
  "Не удалось обновить переписку. Новые сообщения могут быть не видны.";
export const MESSAGES_MORE_FAILED =
  "Не удалось загрузить старые сообщения. Нажмите «Показать раньше», чтобы попробовать снова.";

export const ANSWERS_LABEL = "Отвечает";
export const ANSWERS_GROUP_LABEL = "Кто отвечает";
export const MODE_FAILED =
  "Не получилось переключить. Проверьте интернет и попробуйте ещё раз.";
export const BOT_DISABLED = "Бот выключен в настройках. Отвечает мастер.";

export const AUTHOR_LABEL: Record<Message["author"], string> = {
  client: "Клиент",
  bot: "Бот",
  master: "Мастер",
};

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

export function fetchConversation(api: Api, id: string): Promise<Conversation> {
  return unwrap(api.GET("/conversations/{id}", { params: { path: { id } } }));
}

export function updateHumanMode(api: Api, id: string, humanMode: boolean): Promise<Conversation> {
  return unwrap(
    api.PATCH("/conversations/{id}", { params: { path: { id } }, body: { humanMode } }),
  );
}

/** The bot cannot answer while it is turned off in the settings; unknown settings say nothing. */
export function botDisabledNotice(
  humanMode: boolean,
  botEnabled: boolean | undefined,
): string | null {
  return !humanMode && botEnabled === false ? BOT_DISABLED : null;
}

/** One page of the history, newest first; `before` is the id of the oldest loaded message. */
export function fetchMessages(api: Api, id: string, before: string | undefined): Promise<Message[]> {
  return unwrap(
    api.GET("/conversations/{id}/messages", {
      params: {
        path: { id },
        query: { limit: MESSAGES_PAGE_SIZE, ...(before === undefined ? {} : { before }) },
      },
    }),
  );
}

/** Cursor of the next older page, or `undefined` when the last page is short. */
export function nextMessagesCursor(last: readonly Message[]): string | undefined {
  if (last.length < MESSAGES_PAGE_SIZE) return undefined;
  return last[last.length - 1]?.id;
}

export interface MessageRow {
  id: string;
  author: Message["author"];
  authorLabel: string;
  time: string;
  text: string;
  /** Day mark above the message: set when the day differs from the previous row. */
  day: string | null;
  /** WhatsApp reported a failure; `false` does not mean that the message was delivered. */
  notDelivered: boolean;
}

function dayLabel(day: string, today: string | undefined): string {
  if (day === today) return MESSAGES_TODAY;
  if (today !== undefined && nextDay(day) === today) return MESSAGES_YESTERDAY;
  return formatDayMonth(day);
}

/**
 * Rows from the oldest to the newest, in the server's order: not sorted by `at`, since a late
 * message may be older. `at` already carries the master's offset.
 */
export function messageRows(
  pages: readonly (readonly Message[])[],
  today: string | undefined,
): MessageRow[] {
  const messages = uniqueById(pages).reverse();
  return messages.map(({ id, author, at, text, deliveryFailed }, index) => {
    const day = at.slice(0, 10);
    return {
      id,
      author,
      authorLabel: AUTHOR_LABEL[author],
      time: at.slice(11, 16),
      text: text ?? NO_TEXT_PREVIEW,
      day: messages[index - 1]?.at.slice(0, 10) === day ? null : dayLabel(day, today),
      notDelivered: deliveryFailed === true,
    };
  });
}

/** How long the master may still answer; rounded down so that it never promises more. */
export function windowText(windowClosesAt: string | null, now: Date): string {
  if (windowClosesAt === null) return CLIENT_NEVER_WROTE;
  const left = new Date(windowClosesAt).getTime() - now.getTime();
  if (left <= 0) return WINDOW_CLOSED;
  const minutes = Math.floor(left / 60_000);
  if (minutes < 60) return `${WINDOW_OPEN_PREFIX} ${Math.max(minutes, 1)}${NBSP}мин`;
  return `${WINDOW_OPEN_PREFIX} ${Math.floor(minutes / 60)}${NBSP}ч`;
}

/** Without a name the phone is the title, so it is not repeated here. */
export function conversationSubtitle(
  {
    clientName,
    clientPhone,
    windowClosesAt,
  }: Pick<Conversation, "clientName" | "clientPhone" | "windowClosesAt">,
  now: Date,
): string {
  const window = windowText(windowClosesAt, now);
  return hasName({ name: clientName }) ? `${clientPhone} · ${window}` : window;
}
