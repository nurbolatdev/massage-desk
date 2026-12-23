import { formatDayMonthShort, formatPhone, formatTime } from "@/lib/format";

import { initials } from "./appointmentCard";
import type { Conversation } from "./conversations";
import { localDay, nextDay } from "./days";
import { LOAD_ERROR_TEXT, todayState } from "./todayState";
import type { TodayState, TodayStateInput } from "./todayState";

export const CHATS_TITLE = "Чаты";
export const CHATS_FILTER_LABEL = "Фильтр";
export const ALL_CHATS_LABEL = "Все";
export const WAITING_HEADING = "Ждут вашего ответа";
export const REST_HEADING = "Остальные чаты";
export const OPEN_CHAT_HINT = "Открыть чат";
export const NO_TEXT_MESSAGE = "Сообщение без текста";
export const SHOW_MORE_LABEL = "Показать ещё";
export const MORE_FAILED_TEXT = "Не получилось загрузить ещё чаты. Попробуйте ещё раз.";
export const CHATS_EMPTY_TITLE = "Чатов пока нет";
export const CHATS_EMPTY_TEXT = "Когда клиент напишет в WhatsApp, переписка появится здесь.";
export const NO_WAITING_TITLE = "Никто не ждёт ответа";
export const NO_WAITING_TEXT = "Когда клиенту понадобится ваш ответ, чат появится здесь.";
export const CHATS_OFFLINE_EMPTY_TEXT = "Чаты появятся, когда телефон подключится к интернету.";
export const CHATS_LOAD_ERROR_TEXT = "Не получилось загрузить чаты. Попробуйте ещё раз.";
export const CHATS_REFRESH_FAILED_TITLE = "Не получилось обновить чаты";

/** "Нужна помощь · 2"; without the number while nobody waits. */
export function helpFilterLabel(waiting: number): string {
  return waiting > 0 ? `Нужна помощь · ${waiting}` : "Нужна помощь";
}

export function chatsOfflineText(savedAt: string | null): string {
  const saved = savedAt === null ? "Показаны сохранённые чаты." : `Показаны чаты, сохранённые в ${savedAt}.`;
  return `${saved} Новые сообщения появятся, когда телефон подключится к интернету.`;
}

/** "09:12" today, "вчера", otherwise "30 окт."; the day is counted in the master's zone. */
export function chatTime(at: Date, now: Date, timeZone: string): string {
  const day = localDay(at, timeZone);
  const today = localDay(now, timeZone);
  if (day === today) return formatTime(at, timeZone);
  if (nextDay(day) === today) return "вчера";
  return formatDayMonthShort(at, timeZone);
}

export interface ChatRowView {
  id: string;
  title: string;
  /** Initials, "+7" for a client without a name, or "" when there is nothing to write. */
  avatar: string;
  time: string | null;
  author: "Бот" | "Вы" | null;
  text: string | null;
  /** `text`, in «quotes» when the client wrote it. */
  quoted: string | null;
  /** Spoken label of the whole row. */
  label: string;
}

const AUTHOR_LABEL = { client: null, bot: "Бот", master: "Вы" } as const;

export function chatRow(conversation: Conversation, now: Date, timeZone: string): ChatRowView {
  const { id, clientName, clientPhone, lastMessage } = conversation;
  const name = clientName?.trim() ?? "";
  const title = name === "" ? formatPhone(clientPhone) : name;
  const avatar = name !== "" ? initials(name) : clientPhone.startsWith("+7") ? "+7" : "";
  const time = lastMessage === undefined ? null : chatTime(new Date(lastMessage.at), now, timeZone);
  const author = lastMessage === undefined ? null : AUTHOR_LABEL[lastMessage.author];
  const preview = lastMessage?.preview?.replace(/\s*[\r\n]+\s*/g, " ") ?? null;
  const text = lastMessage === undefined ? null : (preview ?? NO_TEXT_MESSAGE);
  const quoted = lastMessage?.author === "client" && preview !== null ? `«${preview}»` : text;
  const spokenText = author === null ? text : `${author}: ${text}`;
  const label = [title, time, spokenText].filter((part) => part !== null).join(", ");
  return { id, title, avatar, time, author, text, quoted, label };
}

/** View state of the chat list: the shared loading logic with chat-specific load error text. */
export function chatsListState(input: TodayStateInput): TodayState {
  const state = todayState(input);
  return state.errorText === LOAD_ERROR_TEXT ? { ...state, errorText: CHATS_LOAD_ERROR_TEXT } : state;
}
