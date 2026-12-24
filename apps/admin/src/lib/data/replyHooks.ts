import {
  type InfiniteData,
  type MutationState,
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";

import type { Conversation, Message } from "./conversations";
import { queryKeys } from "./queryKeys";
import {
  isHistoryFresh,
  needsConfirmation,
  type ReplyAttempt,
  replyFieldText,
  replyOutcome,
  type ReplyState,
  sendReply,
  windowRefused,
  withMessage,
} from "./reply";

type History = InfiniteData<Message[], string | undefined>;

/** The reply mutations, which the cache keeps in the order they were started. */
function replies(states: readonly MutationState[]): readonly ReplyState[] {
  // The cache does not type its entries; only `useReply` writes under this key.
  return states as readonly ReplyState[];
}

/**
 * Replies to one conversation as the master. The state of sending lives in the mutation cache,
 * so it is still there after the master opens another conversation and comes back.
 * `messages` is the loaded history, newest first.
 */
export function useReply(conversation: Conversation, messages: readonly Message[] | undefined) {
  const { id, windowClosesAt } = conversation;
  const queryClient = useQueryClient();
  const mutationKey = ["reply", id];
  // `null`: the field was not touched since the last send.
  const [draft, setDraft] = useState<string | null>(null);
  // The text waiting for "send again?".
  const [question, setQuestion] = useState<string | null>(null);
  // Attempts whose late arrival in the history was already taken into account.
  const [found, setFound] = useState<readonly number[]>([]);

  const { mutate } = useMutation({
    mutationKey,
    mutationFn: (attempt: ReplyAttempt) => sendReply(api, id, attempt.text),
    // The client gets every request that reaches the server, so a reply must never be
    // repeated on its own, nor paused offline and sent later without the master knowing.
    networkMode: "always",
    retry: false,
    gcTime: Infinity,
    // Here and not in `mutate()`: those callbacks are dropped when the conversation is left.
    onSuccess: async (saved) => {
      // A request started before the send would bring the old history and mode back.
      await queryClient.cancelQueries({ queryKey: queryKeys.conversations.one(id) });
      await queryClient.cancelQueries({ queryKey: queryKeys.conversations.messages(id) });
      queryClient.setQueryData<History>(
        queryKeys.conversations.messages(id),
        (data) => data && withMessage(data, saved),
      );
      // The server hands the conversation to the master when the master replies.
      queryClient.setQueryData<Conversation>(
        queryKeys.conversations.one(id),
        (cached) => cached && { ...cached, humanMode: true },
      );
    },
    onSettled: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations.one(id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations.messages(id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations.lists }),
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations.summary }),
      ]);
    },
  });

  const attempts = replies(
    useMutationState({ filters: { mutationKey }, select: (mutation) => mutation.state }),
  );
  const last = attempts[attempts.length - 1];
  const outcome = replyOutcome(last, messages);
  const fieldText = replyFieldText(draft, last, outcome);

  // A reply that turns out to be delivered must not stay in the field: it would go again
  // without a question. Once per attempt, so the same text can still be typed anew.
  const arrivedLate = attempts.flatMap((attempt, index) =>
    !found.includes(index) && attempt.status === "error" && replyOutcome(attempt, messages) === "sent"
      ? [index]
      : [],
  );
  if (arrivedLate.length > 0) {
    setFound([...found, ...arrivedLate]);
    if (arrivedLate.some((index) => attempts[index]?.variables?.text === fieldText.trim())) {
      setDraft("");
    }
  }

  // Sending decisions read the caches: the last render may be behind them.
  const cachedHistory = () =>
    queryClient.getQueryData<History>(queryKeys.conversations.messages(id))?.pages.flat();
  const cachedAttempts = () =>
    replies(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey })
        .map((mutation) => mutation.state),
    );
  const busy = () => queryClient.isMutating({ mutationKey }) > 0;

  const submit = (text: string, history: readonly Message[]) => {
    setQuestion(null);
    setDraft(null);
    const state = queryClient.getQueryState(queryKeys.conversations.messages(id));
    mutate({
      text,
      windowClosesAt,
      after: history[0]?.id ?? null,
      freshHistory: isHistoryFresh(state, Date.now()),
    });
  };

  /** Returns whether the request has started. */
  const send = (text: string): boolean => {
    const trimmed = text.trim();
    const history = cachedHistory();
    if (trimmed === "" || history === undefined || busy()) return false;
    if (needsConfirmation(trimmed, cachedAttempts(), history)) {
      setQuestion(trimmed);
      return false;
    }
    submit(trimmed, history);
    return true;
  };

  /** Returns whether the request has started. */
  const confirmRepeat = (): boolean => {
    const history = cachedHistory();
    if (question === null || history === undefined || busy()) return false;
    // The message may have been found in the history since the question was asked.
    if (!needsConfirmation(question, cachedAttempts(), history)) {
      setQuestion(null);
      return false;
    }
    submit(question, history);
    return true;
  };

  return {
    fieldText,
    setDraft: (text: string) => setDraft(text),
    attempts,
    outcome,
    sending: outcome === "sending",
    windowRefused: windowRefused(last, outcome, windowClosesAt),
    asking: question !== null && needsConfirmation(question, attempts, messages),
    send,
    confirmRepeat,
    cancelRepeat: () => setQuestion(null),
  };
}
