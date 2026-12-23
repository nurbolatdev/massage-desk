import type { RealtimeChannel } from "@supabase/supabase-js";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useSession } from "@/lib/auth/session";
import { supabase } from "@/lib/auth/supabase";

import {
  subscribeTableChanges,
  type ChangeChannel,
  type ChangeClient,
  type ChangeTable,
} from "./tableChanges";

// Unique per subscription: removeChannel is fire-and-forget, and channel(name)
// would return the channel that is still leaving.
let channelCounter = 0;

// Adapts the Supabase client to the narrow interface used by the subscription.
function createChangeClient(): ChangeClient {
  const channels = new Map<ChangeChannel, RealtimeChannel>();
  return {
    channel(name) {
      channelCounter += 1;
      const raw = supabase.channel(`${name}-${channelCounter}`);
      const channel: ChangeChannel = {
        on(filter, onEvent) {
          raw.on("postgres_changes", filter, () => onEvent());
        },
        subscribe(onStatus) {
          raw.subscribe((status) => onStatus(status));
        },
      };
      channels.set(channel, raw);
      return channel;
    },
    removeChannel(channel) {
      const raw = channels.get(channel);
      channels.delete(channel);
      if (raw) void supabase.removeChannel(raw);
    },
  };
}

/**
 * Runs `invalidate` when one of the tables changes, while the user is signed in.
 * Pass module constants as arguments, otherwise every render subscribes again.
 */
export function useTableChanges(
  channelName: string,
  tables: readonly ChangeTable[],
  invalidate: (queryClient: QueryClient) => Promise<void>,
): void {
  const { status, session } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;
  const live = status === "signedIn" && userId !== null;

  useEffect(() => {
    if (!live) return;
    return subscribeTableChanges(createChangeClient(), channelName, tables, () => {
      void invalidate(queryClient);
    });
  }, [live, userId, queryClient, channelName, tables, invalidate]);
}
