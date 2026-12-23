import type { MutationState } from "@tanstack/react-query";

import { ApiError } from "@/lib/api/errors";

import { REPLY_FAILED_TEXT, REPLY_UNKNOWN_TEXT, REPLY_WINDOW_CLOSED_TEXT } from "./conversationView";
import type { Conversation } from "./conversations";
import type { Message } from "./messages";

/** One press of a send control. */
export interface ReplyAttempt {
  text: string;
  /** A quick reply: its text never goes to the input field. */
  quick: boolean;
  windowClosesAt: string | null;
  /** Id of the newest message at the moment of the press. */
  after: string | null;
}

export type ReplyState = Pick<MutationState<Message, Error, ReplyAttempt>, "status" | "error" | "variables">;

export type ReplyOutcome = "none" | "sending" | "sent" | "failed" | "windowClosed" | "unknown";

export type RepeatRisk = "unknown" | "same";

function sameReply(message: Message, text: string): boolean {
  return message.author === "master" && message.text === text;
}

/** Whether the history, newest first, has the reply above the message it was sent after. */
function arrived(attempt: ReplyAttempt, messages: readonly Message[]): boolean {
  const end = attempt.after === null ? messages.length : messages.findIndex(({ id }) => id === attempt.after);
  // Without the starting point an older message with the same text cannot be told apart.
  if (end < 0) return false;
  return messages.slice(0, end).some((message) => sameReply(message, attempt.text));
}

/** What is known about the last reply. Derived from the current history, so a late message counts. */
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

/** `closed`: the 24-hour window is shut, so the reply cannot be tried again. */
export function replyNotice(outcome: ReplyOutcome, closed = false): string | null {
  if (outcome === "failed") return closed ? REPLY_WINDOW_CLOSED_TEXT : REPLY_FAILED_TEXT;
  if (outcome === "windowClosed") return REPLY_WINDOW_CLOSED_TEXT;
  return outcome === "unknown" ? REPLY_UNKNOWN_TEXT : null;
}

/** Why sending `text` needs a confirmation, or `null` when it does not. */
export function repeatRisk(
  text: string,
  messages: readonly Message[] | undefined,
  outcome: ReplyOutcome,
): RepeatRisk | null {
  // Any new text counts: a corrected typo is the same reply again.
  if (outcome === "unknown") return "unknown";
  const newest = messages?.[0];
  return newest !== undefined && sameReply(newest, text) ? "same" : null;
}

/** The input text: the draft if it was touched, else the text of a typed reply that is not sent yet. */
export function replyFieldText(draft: string | null, last: ReplyState | undefined, outcome: ReplyOutcome): string {
  if (draft !== null) return draft;
  const attempt = last?.variables;
  if (attempt === undefined || attempt.quick || outcome === "none" || outcome === "sent") return "";
  return attempt.text;
}

/** The server refused the reply and the client has not written since. */
export function windowRefused(
  last: ReplyState | undefined,
  outcome: ReplyOutcome,
  conversation: Conversation | undefined,
): boolean {
  if (outcome !== "windowClosed" || conversation === undefined) return false;
  return last?.variables?.windowClosesAt === conversation.windowClosesAt;
}
