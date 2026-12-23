import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";

import { queryKeys } from "./queryKeys";

/** How many clients wait for the master. 0 while unknown; after an error the last known number stays. */
export function useWaitingCount(): number {
  const summary = useQuery({
    queryKey: queryKeys.conversations.summary,
    queryFn: () => unwrap(api.GET("/conversations/summary")),
  });
  return summary.data?.waiting ?? 0;
}
