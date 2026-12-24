import type { InfiniteData, MutationState, QueryState } from "@tanstack/react-query";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

import { CONVERSATIONS_REFRESH_MS, type Message } from "./conversations";

type Api = ReturnType<typeof createApi>;

export const REPLY_MAX_LENGTH = 4096;
/** The server waits for WhatsApp up to 20 seconds and may take about a minute to wake up. */
export const REPLY_TIMEOUT_MS = 90_000;
/** How long a loaded history counts as up to date: it is reloaded every half of this. */
export const REPLY_HISTORY_FRESH_MS = 2 * CONVERSATIONS_REFRESH_MS;

export const REPLY_FIELD_LABEL = "Ответ";
export const REPLY_PLACEHOLDER = "Ответ от имени мастера";
export const REPLY_BOT_HINT = "Сейчас отвечает бот — переключите на «Мастер»";
export const CALL_BACK_REPLY = "Перезвоню";
export const SEND_LABEL = "Отправить";
export const SENDING_LABEL = "Отправляется";
export const REPLY_SENT_TEXT = "Сообщение отправлено";
export const REPLY_OFFLINE_TEXT = "Ответить можно, когда есть интернет.";
export const REPLY_FAILED_TEXT = "Сообщение не отправлено. Попробуйте ещё раз.";
export const REPLY_NOT_SENT_TEXT = "Сообщение не отправлено.";
export const REPLY_UNKNOWN_TEXT =
  "Неизвестно, дошло ли сообщение. Клиент мог его получить, даже если в переписке его нет. Подождите немного или позвоните.";
export const REPLY_WINDOW_CLOSED_NOTICE =
  "Клиент писал больше суток назад. WhatsApp разрешает отвечать только в течение 24 часов. Когда клиент напишет снова, здесь можно будет ответить.";
export const REPLY_NEVER_WROTE_NOTICE =
  "Клиент ещё не писал. WhatsApp разрешает отвечать только после сообщения клиента.";
export const REPEAT_TITLE = "Отправить ещё раз?";
export const REPEAT_TEXT = "Неизвестно, дошло ли прошлое сообщение. Клиент может получить его дважды.";
export const REPEAT_CONFIRM_LABEL = "Да, отправить";
export const REPEAT_CANCEL_LABEL = "Нет, не отправлять";

/**
 * Sends a reply as the master (POST /conversations/{id}/messages), exactly once.
 * The browser sets no network timeout of its own that fits, so the wait is limited here.
 */
export async function sendReply(api: Api, id: string, text: string): Promise<Message> {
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
  data: InfiniteData<Message[], string | undefined>,
  message: Message,
): InfiniteData<Message[], string | undefined> {
  if (data.pages.some((page) => page.some((row) => row.id === message.id))) return data;
  const [first = [], ...rest] = data.pages;
  return { ...data, pages: [[message, ...first], ...rest] };
}

/** One press of the send button. */
export interface ReplyAttempt {
  text: string;
  windowClosesAt: string | null;
  /** Id of the newest message at the moment of the press. */
  after: string | null;
  /** Whether the history was up to date at the moment of the press. */
  freshHistory: boolean;
}

export type ReplyState = Pick<MutationState<Message, Error, ReplyAttempt>, "status" | "error" | "variables">;

export type ReplyOutcome = "none" | "sending" | "sent" | "failed" | "windowClosed" | "unknown";

/** A request in flight does not make the history outdated: it is polled all the time. */
export function isHistoryFresh(
  state: Pick<QueryState, "dataUpdatedAt" | "isInvalidated"> | undefined,
  now: number,
): boolean {
  if (state === undefined || state.isInvalidated) return false;
  return now - state.dataUpdatedAt <= REPLY_HISTORY_FRESH_MS;
}

/** Whether the history, newest first, has the reply above the message it was sent after. */
function arrived(attempt: ReplyAttempt, messages: readonly Message[]): boolean {
  // An old history may miss an earlier message with the same text, which would then look new.
  if (!attempt.freshHistory) return false;
  const end = attempt.after === null ? messages.length : messages.findIndex(({ id }) => id === attempt.after);
  // Without the starting point an older message with the same text cannot be told apart.
  if (end < 0) return false;
  return messages.slice(0, end).some(({ author, text }) => author === "master" && text === attempt.text);
}

/** What is known about a reply. Derived from the current history, so a late message counts. */
export function replyOutcome(last: ReplyState | undefined, messages: readonly Message[] | undefined): ReplyOutcome {
  if (last === undefined || last.status === "idle") return "none";
  if (last.status === "pending") return "sending";
  if (last.status === "success") return "sent";
  const { error, variables } = last;
  if (error instanceof ApiError && error.status !== undefined && error.status >= 400 && error.status < 500) {
    return error.status === 409 && error.code === "REPLY_WINDOW_CLOSED" ? "windowClosed" : "failed";
  }
  // A server error or no answer proves nothing: the client may have received the message.
  return variables !== undefined && arrived(variables, messages ?? []) ? "sent" : "unknown";
}

/**
 * Whether the last decisive reply, oldest first, has an unknown result.
 * A refused one, or one still on its way, settles nothing about the earlier attempts.
 */
function unconfirmed(attempts: readonly ReplyState[], messages: readonly Message[] | undefined): boolean {
  const decisive = attempts
    .map((attempt) => replyOutcome(attempt, messages))
    .filter((outcome) => outcome === "sent" || outcome === "unknown");
  return decisive[decisive.length - 1] === "unknown";
}

/**
 * Whether the client may get `text` twice. Any text asks while the last reply is unconfirmed:
 * it may be the same one corrected. A text that is unconfirmed itself keeps asking after
 * other replies are delivered.
 */
export function needsConfirmation(
  text: string,
  attempts: readonly ReplyState[],
  messages: readonly Message[] | undefined,
): boolean {
  const sameText = attempts.filter((attempt) => attempt.variables?.text === text);
  return unconfirmed(attempts, messages) || unconfirmed(sameText, messages);
}

/**
 * What to say about the replies, oldest first. The refusal of a later reply does not take
 * away the warning about an unconfirmed one. `closed`: the reply cannot be tried again.
 */
export function replyNotices(
  attempts: readonly ReplyState[],
  messages: readonly Message[] | undefined,
  closed: boolean,
): string[] {
  const outcome = replyOutcome(attempts[attempts.length - 1], messages);
  if (outcome === "sending") return [];
  const notices = unconfirmed(attempts, messages) ? [REPLY_UNKNOWN_TEXT] : [];
  if (outcome === "failed") notices.push(closed ? REPLY_NOT_SENT_TEXT : REPLY_FAILED_TEXT);
  if (outcome === "windowClosed") notices.push(REPLY_NOT_SENT_TEXT);
  return notices;
}

/** The input text: the draft if it was touched, else the text of a reply that is not sent yet. */
export function replyFieldText(draft: string | null, last: ReplyState | undefined, outcome: ReplyOutcome): string {
  if (draft !== null) return draft;
  if (outcome === "none" || outcome === "sent") return "";
  return last?.variables?.text ?? "";
}

/** Why the master cannot write, or `null` while the 24-hour window is open. */
export function windowClosedNotice(windowClosesAt: string | null, now: Date, refused: boolean): string | null {
  if (windowClosesAt === null) return REPLY_NEVER_WROTE_NOTICE;
  if (refused || new Date(windowClosesAt).getTime() <= now.getTime()) return REPLY_WINDOW_CLOSED_NOTICE;
  return null;
}

/** The server refused the reply and the client has not written since. */
export function windowRefused(
  last: ReplyState | undefined,
  outcome: ReplyOutcome,
  windowClosesAt: string | null,
): boolean {
  return outcome === "windowClosed" && last?.variables?.windowClosesAt === windowClosesAt;
}
