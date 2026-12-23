import type { MutationState, QueryState } from "@tanstack/react-query";

import { ApiError } from "@/lib/api/errors";

import {
  QUICK_FAILED_TEXT,
  QUICK_WINDOW_CLOSED_TEXT,
  REPLY_FAILED_TEXT,
  REPLY_UNKNOWN_TEXT,
  REPLY_WINDOW_CLOSED_TEXT,
} from "./conversationView";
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
  /** Whether the history was up to date at the moment of the press. */
  freshHistory: boolean;
}

export type ReplyState = Pick<MutationState<Message, Error, ReplyAttempt>, "status" | "error" | "variables">;

export type ReplyOutcome = "none" | "sending" | "sent" | "failed" | "windowClosed" | "unknown";

export type RepeatRisk = "unknown" | "same";

/**
 * How long a loaded history counts as up to date. Long enough to read and type a reply:
 * nothing reloads it meanwhile, and a known change already marks it as outdated.
 */
export const REPLY_HISTORY_FRESH_MS = 10 * 60_000;

export function isHistoryFresh(
  state: Pick<QueryState, "dataUpdatedAt" | "fetchStatus" | "isInvalidated"> | undefined,
  now: number,
): boolean {
  if (state === undefined || state.fetchStatus !== "idle" || state.isInvalidated) return false;
  return now - state.dataUpdatedAt <= REPLY_HISTORY_FRESH_MS;
}

function sameReply(message: Message, text: string): boolean {
  return message.author === "master" && message.text === text;
}

/** Whether the history, newest first, has the reply above the message it was sent after. */
function arrived(attempt: ReplyAttempt, messages: readonly Message[]): boolean {
  // An old history may miss an earlier message with the same text, which would then look new.
  if (!attempt.freshHistory) return false;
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

export interface ReplyNotices {
  notice: string | null;
  /** The refusal of a later reply, shown next to the warning in `notice`. */
  refusalNotice: string | null;
}

/**
 * What to say about the replies. While a typed reply is unconfirmed (`typed`), the refusal
 * of a later one does not take the warning away. `typedLast`: the last reply was typed.
 */
export function replyNotices(
  outcome: ReplyOutcome,
  typed: ReplyOutcome,
  closed = false,
  typedLast = false,
): ReplyNotices {
  if (typed !== "unknown" || outcome === "unknown" || outcome === "sending") {
    return { notice: replyNotice(outcome, closed), refusalNotice: null };
  }
  let refusalNotice = replyNotice(outcome, closed);
  // A quick reply is named, so that its refusal does not read as the outcome of the typed one.
  if (!typedLast && refusalNotice !== null) {
    refusalNotice = outcome === "failed" && !closed ? QUICK_FAILED_TEXT : QUICK_WINDOW_CLOSED_TEXT;
  }
  return { notice: REPLY_UNKNOWN_TEXT, refusalNotice };
}

/** The last reply written in the field. */
export function lastTyped(attempts: readonly ReplyState[]): ReplyState | undefined {
  return [...attempts].reverse().find((attempt) => attempt.variables?.quick === false);
}

/**
 * Whether some typed reply after the last delivered one has an unknown result.
 * A refused repeat, or one still on its way, settles nothing about the earlier attempt.
 */
export function typedUnconfirmed(attempts: readonly ReplyState[], messages: readonly Message[] | undefined): boolean {
  const decisive = [...attempts]
    .reverse()
    .filter((attempt) => attempt.variables?.quick === false)
    .map((attempt) => replyOutcome(attempt, messages))
    .find((outcome) => outcome === "sent" || outcome === "unknown");
  return decisive === "unknown";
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

/**
 * `repeatRisk` against all the replies, oldest first. An unconfirmed reply with this text stays
 * so until the history has it or a later send of the same text succeeds: a refused retry or
 * a reply with another text does not settle whether it has reached the client.
 * A typed text also asks while a typed reply is unconfirmed: it may be the same one corrected.
 */
export function sendRisk(
  text: string,
  quick: boolean,
  attempts: readonly ReplyState[],
  messages: readonly Message[] | undefined,
): RepeatRisk | null {
  const decisive = [...attempts]
    .reverse()
    .find(
      (attempt) =>
        attempt.variables?.text === text &&
        (attempt.status === "success" || replyOutcome(attempt, messages) === "unknown"),
    );
  if (decisive !== undefined && decisive.status !== "success") return "unknown";
  if (!quick && typedUnconfirmed(attempts, messages)) return "unknown";
  return repeatRisk(text, messages, replyOutcome(attempts[attempts.length - 1], messages));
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
