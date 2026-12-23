import { StyleSheet, Text, View } from "react-native";
import type { TextStyle, ViewStyle } from "react-native";

import type { MessageRowView } from "@/lib/data/conversationView";
import { colors, radii, space, typography } from "@/theme";

// from the Chat mockup
const BUBBLE_MAX_WIDTH = "82%";

/** A message with its author above it, and the day mark when it is the first of a day. */
export function MessageBubble({ message }: { message: MessageRowView }) {
  const look = LOOKS[message.author];
  return (
    <View style={styles.item}>
      {message.day !== null && (
        <View style={styles.day}>
          <Text style={styles.dayText}>{message.day}</Text>
        </View>
      )}
      <View accessible accessibilityLabel={message.label} style={[styles.message, look.side]}>
        <Text style={styles.author}>{message.authorLabel}</Text>
        <View style={[styles.bubble, look.bubble]}>
          <Text style={[styles.text, look.text, message.noText && styles.noText]}>{message.text}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: space[10] },
  day: {
    alignSelf: "center",
    paddingVertical: space[4],
    paddingHorizontal: space[12],
    borderRadius: radii.full,
    backgroundColor: colors.segmentBg,
  },
  dayText: { ...typography.label, color: colors.muted },
  message: { gap: space[4] },
  author: { ...typography.label, color: colors.muted, paddingHorizontal: space[6] },
  bubble: {
    maxWidth: BUBBLE_MAX_WIDTH,
    paddingVertical: space[10],
    paddingHorizontal: space[14],
    borderRadius: radii[18],
  },
  text: typography.body,
  noText: { fontStyle: "italic" },
  start: { alignItems: "flex-start" },
  end: { alignItems: "flex-end" },
  // The corner next to the author's label is cut.
  clientBubble: { backgroundColor: colors.surface, borderTopLeftRadius: radii[4] },
  botBubble: { backgroundColor: colors.primarySoft, borderTopRightRadius: radii[4] },
  masterBubble: { backgroundColor: colors.primary, borderTopRightRadius: radii[4] },
  darkText: { color: colors.ink },
  lightText: { color: colors.onPrimary },
});

const LOOKS: Record<MessageRowView["author"], { side: ViewStyle; bubble: ViewStyle; text: TextStyle }> = {
  client: { side: styles.start, bubble: styles.clientBubble, text: styles.darkText },
  bot: { side: styles.end, bubble: styles.botBubble, text: styles.darkText },
  master: { side: styles.end, bubble: styles.masterBubble, text: styles.lightText },
};
