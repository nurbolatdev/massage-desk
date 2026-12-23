import { formatDayMonth, formatDayMonthShort, formatPhone, formatTime, formatTimeShort } from "@/lib/format";

import { weekdayShort } from "./calendar";
import { NO_TEXT_MESSAGE, chatTime } from "./chatsList";
import type { Conversation } from "./conversations";
import { addDays, localDay, nextDay } from "./days";
import type { Message } from "./messages";
import { LOAD_ERROR_TEXT, todayState } from "./todayState";
import type { TodayState, TodayStateInput } from "./todayState";

export const CHAT_FALLBACK_TITLE = "Чат";
export const ANSWERS_LABEL = "Отвечает:";
export const ANSWERS_GROUP_LABEL = "Кто отвечает";
export const BOT_ANSWERS = "Бот";
export const MASTER_ANSWERS = "Я";
export const BOT_SILENT_TEXT = "Бот молчит. Отвечаете вы.";
export const BOT_DISABLED_TEXT = "Бот выключен в настройках. Отвечаете вы.";
export const MODE_FAILED_TEXT = "Не получилось переключить. Проверьте интернет и попробуйте ещё раз.";
export const SHOW_OLDER_LABEL = "Показать раньше";
export const OLDER_FAILED_TEXT = "Не получилось загрузить старые сообщения. Попробуйте ещё раз.";
export const NO_MESSAGES_TEXT = "Сообщений пока нет";
export const CHAT_NOT_FOUND_TITLE = "Чат не найден";
export const CHAT_NOT_FOUND_TEXT = "Вернитесь к списку чатов и откройте его ещё раз.";
export const CHAT_OFFLINE_EMPTY_TEXT = "Переписка появится, когда телефон подключится к интернету.";
export const CHAT_LOAD_ERROR_TEXT = "Не получилось загрузить переписку. Попробуйте ещё раз.";
export const CHAT_REFRESH_FAILED_TITLE = "Не получилось обновить переписку";

export const QUICK_REPLIES = ["Здравствуйте! Отвечу лично.", "Перезвоню через 10 минут", "Да, приходите"] as const;
export const REPLY_FIELD_LABEL = "Сообщение";
export const REPLY_PLACEHOLDER = "Ваше сообщение";
export const REPLY_BOT_PLACEHOLDER = "Нажмите «Я», чтобы ответить";
export const SEND_LABEL = "Отправить";
export const SENDING_LABEL = "Отправляется";
export const REPLY_OFFLINE_TEXT = "Ответить можно, когда телефон подключится к интернету.";
export const REPLY_FAILED_TEXT = "Сообщение не отправлено. Попробуйте ещё раз.";
export const REPLY_WINDOW_CLOSED_TEXT = "Сообщение не отправлено.";
export const QUICK_FAILED_TEXT = "Быстрый ответ не отправлен. Попробуйте ещё раз.";
export const QUICK_WINDOW_CLOSED_TEXT = "Быстрый ответ не отправлен.";
export const REPLY_UNKNOWN_TEXT =
  "Неизвестно, дошло ли сообщение. Клиент мог его получить, даже если в переписке его нет. Подождите немного или позвоните.";
export const REPEAT_TITLE = "Отправить ещё раз?";
export const REPEAT_YES = "Да, отправить";
export const REPEAT_NO = "Нет, не отправлять";
export const REPEAT_TEXT = {
  unknown: "Неизвестно, дошло ли прошлое сообщение. Клиент может получить его дважды.",
  same: "Это сообщение вы уже отправили.",
} as const;
export const REPLY_MAX_LENGTH = 4096;

export function chatOfflineText(savedAt: string | null): string {
  const saved =
    savedAt === null ? "Показана сохранённая переписка." : `Показана переписка, сохранённая в ${savedAt}.`;
  return `${saved} Новые сообщения появятся, когда телефон подключится к интернету.`;
}

/** WhatsApp allows free text only until `windowClosesAt`; `null` means the client never wrote. */
export function windowClosed(conversation: Conversation, now: Date): boolean {
  const { windowClosesAt } = conversation;
  return windowClosesAt === null || new Date(windowClosesAt).getTime() <= now.getTime();
}

export interface WindowNotice {
  before: string;
  /** The part of the sentence shown in bold. */
  strong: string;
  after: string;
}

/**
 * Explanation of the closed 24-hour window, or `null` while it is open.
 * `refused`: the server has already rejected a reply, whatever the phone's clock says.
 */
export function windowNotice(conversation: Conversation, now: Date, refused = false): WindowNotice | null {
  if (!refused && !windowClosed(conversation, now)) return null;
  const reason =
    conversation.windowClosesAt === null ? "Клиент ещё не писал вам." : "Клиент писал больше суток назад.";
  return {
    before: `${reason} WhatsApp разрешает отправить только `,
    strong: "готовый шаблон",
    after: ". Когда клиент ответит, можно писать как обычно.",
  };
}

/** Banner saying that the master is the one to answer, or `null` when the bot does. */
export function answersNotice(humanMode: boolean, botEnabled: boolean | undefined): string | null {
  if (humanMode) return BOT_SILENT_TEXT;
  return botEnabled === false ? BOT_DISABLED_TEXT : null;
}

/** "запись сегодня, 9:00", "запись вт, 9:00" within six days, then "запись 9 нояб., 9:00". */
function appointmentText(at: Date, now: Date, timeZone: string): string {
  const day = localDay(at, timeZone);
  const today = localDay(now, timeZone);
  let date: string;
  if (day === today) date = "сегодня";
  else if (day <= addDays(today, 6)) date = weekdayShort(day).toLowerCase();
  else date = formatDayMonthShort(at, timeZone);
  return `запись ${date}, ${formatTimeShort(at, timeZone)}`;
}

/** The part of the header after the phone: the last message of a closed chat, else the next appointment. */
function headerDetail(
  conversation: Conversation,
  nextAppointmentAt: string | null,
  now: Date,
  timeZone: string,
): string | null {
  if (windowClosed(conversation, now)) {
    const { lastMessage } = conversation;
    return lastMessage === undefined
      ? null
      : `последнее сообщение ${chatTime(new Date(lastMessage.at), now, timeZone)}`;
  }
  if (nextAppointmentAt === null) return null;
  const at = new Date(nextAppointmentAt);
  // A saved answer can still name an appointment that has already started.
  return at.getTime() > now.getTime() ? appointmentText(at, now, timeZone) : null;
}

export function chatHeader(
  conversation: Conversation,
  nextAppointmentAt: string | null,
  now: Date,
  timeZone: string | undefined,
): { title: string; subtitle: string | null } {
  const name = conversation.clientName?.trim() ?? "";
  const phone = formatPhone(conversation.clientPhone);
  const detail = timeZone === undefined ? null : headerDetail(conversation, nextAppointmentAt, now, timeZone);
  // Without a name the phone is the title and is not repeated below it.
  const parts = [name === "" ? null : phone, detail].filter((part) => part !== null);
  return { title: name === "" ? phone : name, subtitle: parts.length === 0 ? null : parts.join(" · ") };
}

const AUTHOR_LABEL = { client: "Клиент", bot: "Бот", master: "Вы" } as const;

export interface MessageRowView {
  id: string;
  author: Message["author"];
  authorLabel: "Клиент" | "Бот" | "Вы";
  text: string;
  /** The message has no text (media, template); `text` says so. */
  noText: boolean;
  /** Day mark shown above the message: set on the oldest loaded message of each day. */
  day: string | null;
  /** Spoken label of the message. */
  label: string;
}

function dayLabel(at: Date, now: Date, timeZone: string): string {
  const day = localDay(at, timeZone);
  const today = localDay(now, timeZone);
  if (day === today) return "Сегодня";
  if (nextDay(day) === today) return "Вчера";
  return formatDayMonth(at, timeZone);
}

/** Rows in the given order, newest first. */
export function messageRows(messages: readonly Message[], now: Date, timeZone: string): MessageRowView[] {
  return messages.map(({ id, author, at, text }, index) => {
    const date = new Date(at);
    const older = messages[index + 1];
    const firstOfDay = older === undefined || localDay(new Date(older.at), timeZone) !== localDay(date, timeZone);
    const authorLabel = AUTHOR_LABEL[author];
    const shown = text ?? NO_TEXT_MESSAGE;
    return {
      id,
      author,
      authorLabel,
      text: shown,
      noText: text === null,
      day: firstOfDay ? dayLabel(date, now, timeZone) : null,
      label: `${authorLabel}, ${formatTime(date, timeZone)}: ${shown}`,
    };
  });
}

/** View state of one chat: the shared loading logic with chat-specific load error text. */
export function conversationState(input: TodayStateInput): TodayState {
  const state = todayState(input);
  return state.errorText === LOAD_ERROR_TEXT ? { ...state, errorText: CHAT_LOAD_ERROR_TEXT } : state;
}
