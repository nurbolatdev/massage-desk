import type { InfiniteData, QueryClient, QueryKey, UseInfiniteQueryResult } from "@tanstack/react-query";

type PagedList = UseInfiniteQueryResult<unknown>;

/** What a paged list has to report: an error of a refresh and a failed next page. */
export function pagedListErrors(
  list: Pick<PagedList, "data" | "error" | "isFetching" | "isFetchNextPageError">,
) {
  // While pages are being fetched, or after a failed next page, the kept error says nothing about a refresh.
  const stale = list.data !== undefined && (list.isFetching || list.isFetchNextPageError);
  return {
    refreshError: stale ? null : list.error,
    moreFailed: list.isFetchNextPageError && !list.isFetching,
  };
}

/** Loads the next page of the list kept under `queryKey`, without losing live updates. */
export async function loadNextPage(
  queryClient: QueryClient,
  queryKey: QueryKey,
  list: Pick<PagedList, "isFetching" | "isRefetchError" | "refetch" | "fetchNextPage">,
): Promise<void> {
  // `fetchNextPage` cancels a running refresh, and a new message could then stay unseen.
  if (list.isFetching) return;
  // A next page on top of pages that failed to refresh would hide the failure and leave them old.
  if (list.isRefetchError && (await list.refetch()).isError) return;
  const state = () => queryClient.getQueryState<InfiniteData<unknown>>(queryKey);
  const pages = state()?.data?.pages.length ?? 0;
  const updates = state()?.dataUpdateCount ?? 0;
  const next = await list.fetchNextPage();
  // No state: the cache was cleared while the page was loading.
  if (next.isError || !state() || (state()?.data?.pages.length ?? 0) > pages) return;
  // A live update cancels the request: let its refresh finish and ask once more.
  // Without a refresh, running or done, the request was dropped for another reason.
  if (!next.isFetching && (state()?.dataUpdateCount ?? 0) <= updates) return;
  if (next.isFetching && (await list.refetch({ cancelRefetch: false })).isError) return;
  await list.fetchNextPage();
}
