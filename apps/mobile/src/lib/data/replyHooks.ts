import type { InfiniteData, MutationState } from "@tanstack/react-query";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";

import type { Conversation } from "./conversations";
import type { Message } from "./messages";
import { sendMessage, toMessages, withMessage } from "./messages";
import { queryKeys } from "./queryKeys";
import { isHistoryFresh, lastTyped, replyFieldText, replyOutcome, sendRisk, typedUnconfirmed, windowRefused } from "./reply";
import type { RepeatRisk, ReplyAttempt, ReplyState } from "./reply";

interface Question {
  risk: RepeatRisk;
  text: string;
  quick: boolean;
}

/** The reply mutations, which the cache keeps in the order they were started. */
function replies(states: readonly MutationState[]): readonly ReplyState[] {
  // The cache does not type its entries; only `useReply` writes under this key.
  return states as readonly ReplyState[];
}

/**
 * Replies to one chat as the master. The state of sending lives in the mutation cache,
 * so it is still there after the master leaves the chat and comes back.
 */
export function useReply(id: string, conversation: Conversation | undefined, messages: readonly Message[] | undefined) {
  const queryClient = useQueryClient();
  const mutationKey = ["reply", id];
  // `null`: the field was not touched since the last send.
  const [draft, setDraft] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);

  const { mutate } = useMutation({
    mutationKey,
    mutationFn: (attempt: ReplyAttempt) => sendMessage(api, id, attempt.text),
    // The client gets every request that reaches the server, so a reply must never be
    // repeated on its own, nor paused offline and sent later without the master knowing.
    networkMode: "always",
    retry: false,
    gcTime: Infinity,
    // Here and not in `mutate()`: those callbacks are dropped when the screen is closed.
    onSuccess: async (saved) => {
      // A request started before the send would bring the old history and mode back.
      await queryClient.cancelQueries({ queryKey: queryKeys.conversations.one(id) });
      await queryClient.cancelQueries({ queryKey: queryKeys.conversations.messages(id) });
      queryClient.setQueryData<InfiniteData<Message[], string | null>>(
        queryKeys.conversations.messages(id),
        (data) => data && withMessage(data, saved),
      );
      // The server hands the chat to the master when the master replies.
      queryClient.setQueryData<Conversation>(
        queryKeys.conversations.one(id),
        (chat) => chat && { ...chat, humanMode: true },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    },
  });

  const states = useMutationState({ filters: { mutationKey }, select: (mutation) => mutation.state });
  const attempts = replies(states);
  const last = attempts[attempts.length - 1];
  const outcome = replyOutcome(last, messages);
  // The field follows the last typed reply: a quick one after it must not settle its text.
  const typed = lastTyped(attempts);
  const typedOutcome = replyOutcome(typed, messages);

  // Sending decisions read the caches: the last render may be behind them.
  const current = () => {
    const sent = replies(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey })
        .map((mutation) => mutation.state),
    );
    const data = queryClient.getQueryData<InfiniteData<Message[], string | null>>(queryKeys.conversations.messages(id));
    const history = data && toMessages(data);
    return { attempts: sent, history };
  };
  const busy = () => queryClient.isMutating({ mutationKey }) > 0;

  const submit = (text: string, quick: boolean, windowClosesAt: string | null) => {
    const now = current();
    setQuestion(null);
    // A quick reply leaves the field as it is.
    if (!quick) setDraft(null);
    const state = queryClient.getQueryState(queryKeys.conversations.messages(id));
    const freshHistory = isHistoryFresh(state, Date.now());
    mutate({ text, quick, windowClosesAt, after: now.history?.[0]?.id ?? null, freshHistory });
  };

  const send = (text: string, quick: boolean) => {
    const trimmed = text.trim();
    if (trimmed === "" || conversation === undefined || busy()) return;
    const now = current();
    const risk = sendRisk(trimmed, quick, now.attempts, now.history);
    if (risk === null) submit(trimmed, quick, conversation.windowClosesAt);
    else setQuestion({ risk, text: trimmed, quick });
  };

  const confirmRepeat = () => {
    if (question === null || conversation === undefined || busy()) return;
    const now = current();
    // The message has been found in the history since the question was asked.
    if (question.risk === "unknown" && sendRisk(question.text, question.quick, now.attempts, now.history) !== "unknown") {
      setQuestion(null);
    }
    else submit(question.text, question.quick, conversation.windowClosesAt);
  };

  const cancelRepeat = () => setQuestion(null);

  const resolved = question?.risk === "unknown" && sendRisk(question.text, question.quick, attempts, messages) !== "unknown";

  return {
    fieldText: replyFieldText(draft, typed, typedOutcome),
    setDraft: (text: string) => setDraft(text),
    outcome,
    // "unknown" also when a later typed reply was refused: the earlier one may still have arrived.
    typedOutcome: typedUnconfirmed(attempts, messages) ? ("unknown" as const) : typedOutcome,
    typedLast: last !== undefined && last === typed,
    sending: outcome === "sending",
    windowRefused: windowRefused(last, outcome, conversation),
    repeat: question === null || resolved ? null : question.risk,
    send,
    confirmRepeat,
    cancelRepeat,
  };
}
