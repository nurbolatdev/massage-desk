import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/data/queryKeys";

import type { ChangeTable } from "./tableChanges";
import { useTableChanges } from "./useTableChanges";

const CHANNEL_NAME = "conversations-changes";
const TABLES: readonly ChangeTable[] = ["conversations", "messages"];

function invalidateConversations(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
}

/** Reloads the conversation data when a chat or a message changes. Renders nothing. */
export function ConversationsRealtime() {
  useTableChanges(CHANNEL_NAME, TABLES, invalidateConversations);
  return null;
}
