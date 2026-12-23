import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import { cardLoad } from "./appointmentCard";
import { fetchConversations, nextConversationsOffset, toConversations } from "./conversations";
import { useSettings } from "./hooks";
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

  // While pages are being fetched, or after a failed next page, the kept error says nothing about a refresh.
  const stale = list.data !== undefined && (list.isFetching || list.isFetchNextPageError);
  const load = cardLoad({
    appointmentsLoaded: list.data !== undefined,
    settingsLoaded: settings.data !== undefined,
    settingsError: settings.error,
    appointmentsError: stale ? null : list.error,
  });

  const refetch = () => {
    void settings.refetch();
    // All conversation queries, so the waiting count is refreshed together with the list.
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
  };

  const loadMore = async () => {
    // `fetchNextPage` cancels a running refresh, and a new message could then stay unseen.
    if (list.isFetching) return;
    // A next page on top of pages that failed to refresh would hide the failure and leave them old.
    if (list.isRefetchError && (await list.refetch()).isError) return;
    await list.fetchNextPage();
  };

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
    moreFailed: list.isFetchNextPageError && !list.isFetching,
    fetching: list.isFetching,
  };
}
