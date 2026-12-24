import { useInfiniteQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

import { fetchWebhookDeliveries, nextWebhooksCursor, WEBHOOKS_REFRESH_MS } from "./webhooks";

const WEBHOOK_DELIVERIES_KEY = ["webhookDeliveries"] as const;

export function useWebhookDeliveries() {
  return useInfiniteQuery({
    queryKey: WEBHOOK_DELIVERIES_KEY,
    queryFn: ({ pageParam }) => fetchWebhookDeliveries(api, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextWebhooksCursor,
    // Polling a query without data would swap the error card for the skeleton.
    refetchInterval: (query) => (query.state.data === undefined ? false : WEBHOOKS_REFRESH_MS),
  });
}
