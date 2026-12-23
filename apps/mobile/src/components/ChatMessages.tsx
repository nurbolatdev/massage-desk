import type { ReactElement } from "react";
import { FlatList, ScrollView, StyleSheet, Text } from "react-native";

import { MessageBubble } from "@/components/MessageBubble";
import { NO_MESSAGES_TEXT } from "@/lib/data/conversationView";
import type { MessageRowView } from "@/lib/data/conversationView";
import { colors, space, typography } from "@/theme";

type Props = {
  /** Newest first. */
  rows: readonly MessageRowView[];
  /** Shown under the newest message. */
  status: ReactElement | null;
  /** Shown above the oldest message. */
  older: ReactElement | null;
};

const renderMessage = ({ item }: { item: MessageRowView }) => <MessageBubble message={item} />;

export function ChatMessages({ rows, status, older }: Props) {
  // Not ListEmptyComponent: an inverted list turns it back through `style`, and a component
  // that ignores `style` would be drawn upside down.
  if (rows.length === 0) {
    return (
      <ScrollView contentContainerStyle={[styles.content, styles.empty]} keyboardShouldPersistTaps="handled">
        <Text style={styles.emptyText}>{NO_MESSAGES_TEXT}</Text>
        {status}
      </ScrollView>
    );
  }
  // Inverted, so the chat opens on the newest message: the header is at the bottom, the footer at the top.
  return (
    <FlatList
      inverted
      style={styles.list}
      contentContainerStyle={styles.content}
      data={rows}
      renderItem={renderMessage}
      ListHeaderComponent={status ?? undefined}
      ListFooterComponent={older ?? undefined}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingVertical: space[12], paddingHorizontal: space[14], gap: space[10] },
  empty: { flexGrow: 1, justifyContent: "center" },
  emptyText: { ...typography.body, color: colors.muted, textAlign: "center" },
});
