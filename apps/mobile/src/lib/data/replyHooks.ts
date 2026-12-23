import type { InfiniteData, MutationState } from "@tanstack/react-query";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";

import type { Conversation } from "./conversations";
import type { Message } from "./messages";
import { sendMessage, toMessages, withMessage } from "./messages";
import { queryKeys } from "./queryKeys";
import { repeatRisk, replyFieldText, replyOutcome, windowRefused } from "./reply";
import type { RepeatRisk, ReplyAttempt, ReplyState } from "./reply";

interface Question {
  risk: RepeatRisk;
  text: string;
  quick: boolean;
}

/** The newest of the reply mutations, which the cache keeps in the order they were started. */
function lastReply(states: readonly MutationState[]): ReplyState | undefined {
  // The cache does not type its entries; only `useReply` writes under this key.
  return states[states.length - 1] as ReplyState | undefined;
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
  const last = lastReply(states);
  const outcome = replyOutcome(last, messages);

  // Sending decisions read the caches: the last render may be behind them.
  const current = () => {
    const attempt = lastReply(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey })
        .map((mutation) => mutation.state),
    );
    const data = queryClient.getQueryData<InfiniteData<Message[], string | null>>(queryKeys.conversations.messages(id));
    const history = data && toMessages(data);
    return { attempt, history, outcome: replyOutcome(attempt, history) };
  };
  const busy = () => queryClient.isMutating({ mutationKey }) > 0;

  const submit = (text: string, quick: boolean, windowClosesAt: string | null) => {
    const now = current();
    setQuestion(null);
    // A quick reply leaves the field as it is.
    setDraft((typed) => (quick ? (typed ?? replyFieldText(null, now.attempt, now.outcome)) : null));
    mutate({ text, quick, windowClosesAt, after: now.history?.[0]?.id ?? null });
  };

  const send = (text: string, quick: boolean) => {
    const trimmed = text.trim();
    if (trimmed === "" || conversation === undefined || busy()) return;
    const now = current();
    const risk = repeatRisk(trimmed, now.history, now.outcome);
    if (risk === null) submit(trimmed, quick, conversation.windowClosesAt);
    else setQuestion({ risk, text: trimmed, quick });
  };

  const confirmRepeat = () => {
    if (question === null || conversation === undefined || busy()) return;
    // The message has been found in the history since the question was asked.
    if (question.risk === "unknown" && current().outcome !== "unknown") setQuestion(null);
    else submit(question.text, question.quick, conversation.windowClosesAt);
  };

  const cancelRepeat = () => setQuestion(null);

  const resolved = question?.risk === "unknown" && outcome !== "unknown";

  return {
    fieldText: replyFieldText(draft, last, outcome),
    setDraft: (text: string) => setDraft(text),
    outcome,
    sending: outcome === "sending",
    windowRefused: windowRefused(last, outcome, conversation),
    repeat: question === null || resolved ? null : question.risk,
    send,
    confirmRepeat,
    cancelRepeat,
  };
}
