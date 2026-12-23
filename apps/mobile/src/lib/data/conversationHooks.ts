import type { InfiniteData } from "@tanstack/react-query";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import { cardLoad } from "./appointmentCard";
import type { Conversation } from "./conversations";
import {
  fetchConversation,
  fetchConversations,
  isConversationNotFound,
  nextConversationsOffset,
  toConversations,
  updateHumanMode,
} from "./conversations";
import { useClientStats, useSettings } from "./hooks";
import { fetchMessages, nextMessagesCursor, toMessages } from "./messages";
import { loadNextPage, pagedListErrors } from "./pagedList";
import { queryKeys } from "./queryKeys";

/** How many clients wait for the master. 0 while unknown; after an error the last known number stays. */
export function useWaitingCount(): number {
  const summary = useQuery({
    queryKey: queryKeys.conversations.summary,
    queryFn: () => unwrap(api.GET("/conversations/summary")),
  });
  return summary.data?.waiting ?? 0;
}

/** The chat list, page by page, with the master's time zone needed to show message times. */
export function useConversations() {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const list = useInfiniteQuery({
    queryKey: queryKeys.conversations.list,
    queryFn: ({ pageParam }) => fetchConversations(api, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextConversationsOffset,
    select: toConversations,
  });

  const { refreshError, moreFailed } = pagedListErrors(list);
  const load = cardLoad({
    appointmentsLoaded: list.data !== undefined,
    settingsLoaded: settings.data !== undefined,
    settingsError: settings.error,
    appointmentsError: refreshError,
  });

  const refetch = () => {
    void settings.refetch();
    // All conversation queries, so the waiting count is refreshed together with the list.
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
  };

  const loadMore = () => loadNextPage(queryClient, queryKeys.conversations.list, list);

  return {
    timeZone: settings.data?.timeZone,
    conversations: list.data,
    hasData: load.hasData,
    error: load.error,
    refreshError: load.refreshError,
    dataUpdatedAt: list.dataUpdatedAt,
    refetch,
    hasMore: list.hasNextPage,
    loadMore,
    loadingMore: list.isFetchingNextPage,
    moreFailed,
    fetching: list.isFetching,
  };
}

/** One chat with its history, page by page, and the client's next appointment. */
export function useConversation(id: string) {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const enabled = id !== "";
  const one = useQuery({
    queryKey: queryKeys.conversations.one(id),
    queryFn: () => fetchConversation(api, id),
    enabled,
  });
  const history = useInfiniteQuery({
    queryKey: queryKeys.conversations.messages(id),
    queryFn: ({ pageParam }: { pageParam: string | null }) => fetchMessages(api, id, pageParam),
    initialPageParam: null,
    getNextPageParam: nextMessagesCursor,
    select: toMessages,
    enabled,
  });

  // The row of the chat list has the name and the phone before the chat itself is loaded,
  // and it is the newer of the two when only the list could be refreshed.
  const list = queryClient.getQueryState<InfiniteData<Conversation[]>>(queryKeys.conversations.list);
  const row = list?.data === undefined ? undefined : toConversations(list.data).find((c) => c.id === id);
  const conversation =
    row !== undefined && (list?.dataUpdatedAt ?? 0) > one.dataUpdatedAt ? row : (one.data ?? row);
  // The next appointment is an extra: its loading and errors never block the screen.
  const stats = useClientStats(conversation?.clientId);

  const gone = isConversationNotFound(one.error) || isConversationNotFound(history.error);
  const { refreshError, moreFailed } = pagedListErrors(history);
  const load = cardLoad({
    appointmentsLoaded: conversation !== undefined && history.data !== undefined,
    settingsLoaded: settings.data !== undefined,
    settingsError: settings.error,
    appointmentsError: gone ? null : (one.error ?? refreshError),
  });

  const refetch = () => {
    void settings.refetch();
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    if (conversation !== undefined) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.clients.stats(conversation.clientId) });
    }
  };

  const loadMore = () => loadNextPage(queryClient, queryKeys.conversations.messages(id), history);

  return {
    conversation,
    messages: history.data,
    timeZone: settings.data?.timeZone,
    botEnabled: settings.data?.botEnabled,
    nextAppointmentAt: stats.data?.nextAppointmentAt ?? null,
    hasData: load.hasData,
    notFound: id === "" || gone,
    error: load.error,
    refreshError: load.refreshError,
    dataUpdatedAt: history.dataUpdatedAt,
    refetch,
    hasMore: history.hasNextPage,
    loadMore,
    loadingMore: history.isFetchingNextPage,
    moreFailed,
    fetching: history.isFetching,
  };
}

/** Switches who answers the chat: the master (`true`) or the bot. */
export function useChangeHumanMode(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (humanMode: boolean) => updateHumanMode(api, id, humanMode),
    // Fail fast when offline instead of pausing the request with the switch stuck.
    networkMode: "always",
    onSuccess: async (saved) => {
      // A request started before the switch would bring the old mode back.
      await queryClient.cancelQueries({ queryKey: queryKeys.conversations.one(id) });
      queryClient.setQueryData(queryKeys.conversations.one(id), saved);
    },
    // Waiting chats, their order and the count change too; the screen does not wait for them.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    },
  });
}
