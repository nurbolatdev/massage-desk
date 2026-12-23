import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";

import { OPEN_CHAT_HINT } from "@/lib/data/chatsList";
import type { ChatRowView } from "@/lib/data/chatsList";
import { colors, radii, space, typography } from "@/theme";

import { PRESSED_OPACITY } from "./pressed";

// from the Chats mockup
const WAITING_AVATAR_SIZE = 48;
const AVATAR_SIZE = 46;
const ROW_MIN_HEIGHT = 72;
const ICON_SIZE = 22;

/** Initials or "+7" in a circle that grows with the system font; an icon when there is nothing to write. */
function ChatAvatar({
  text,
  circleStyle,
  textStyle,
  iconColor,
}: {
  text: string;
  circleStyle: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
  iconColor: string;
}) {
  return (
    <View style={[styles.avatar, circleStyle]}>
      {text === "" ? (
        <Feather name="user" size={ICON_SIZE} color={iconColor} accessible={false} />
      ) : (
        <Text style={textStyle}>{text}</Text>
      )}
    </View>
  );
}

function ChatHeading({ title, time, timeStyle }: { title: string; time: string | null; timeStyle: StyleProp<TextStyle> }) {
  return (
    <View style={styles.heading}>
      <Text numberOfLines={2} style={styles.name}>
        {title}
      </Text>
      {time !== null && <Text style={[styles.time, timeStyle]}>{time}</Text>}
    </View>
  );
}

/** A conversation that waits for the master's answer. */
export function WaitingChatCard({ chat, onPress }: { chat: ChatRowView; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chat.label}
      accessibilityHint={OPEN_CHAT_HINT}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <ChatAvatar
        text={chat.avatar}
        circleStyle={styles.cardAvatar}
        textStyle={styles.cardAvatarText}
        iconColor={colors.onAccent}
      />
      <View style={styles.body}>
        <ChatHeading title={chat.title} time={chat.time} timeStyle={styles.cardTime} />
        {chat.quoted !== null && (
          <Text numberOfLines={1} style={styles.cardMessage}>
            {chat.quoted}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** Any other conversation: a row inside the screen's card, with a line above all but the first. */
export function ChatRow({ chat, divider, onPress }: { chat: ChatRowView; divider: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chat.label}
      accessibilityHint={OPEN_CHAT_HINT}
      onPress={onPress}
      style={({ pressed }) => [styles.row, divider && styles.divider, pressed && styles.pressed]}
    >
      <ChatAvatar
        text={chat.avatar}
        circleStyle={styles.rowAvatar}
        textStyle={styles.rowAvatarText}
        iconColor={colors.primaryStrong}
      />
      <View style={styles.body}>
        <ChatHeading title={chat.title} time={chat.time} timeStyle={styles.rowTime} />
        {chat.text !== null && (
          <View style={styles.message}>
            {chat.author !== null && (
              <View style={[styles.tag, chat.author === "Бот" ? styles.botTag : styles.masterTag]}>
                <Text style={[styles.tagText, chat.author === "Бот" ? styles.botTagText : styles.masterTagText]}>
                  {chat.author}
                </Text>
              </View>
            )}
            <Text numberOfLines={1} style={styles.messageText}>
              {chat.text}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[12],
    padding: space[14],
    borderRadius: radii[18],
    backgroundColor: colors.accentSoft,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[12],
    minHeight: ROW_MIN_HEIGHT,
    paddingVertical: space[12],
    paddingHorizontal: space[14],
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  pressed: { opacity: PRESSED_OPACITY },
  avatar: { borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  cardAvatar: { minWidth: WAITING_AVATAR_SIZE, minHeight: WAITING_AVATAR_SIZE, backgroundColor: colors.accent },
  cardAvatarText: { ...typography.body, fontWeight: "800", color: colors.onAccent },
  rowAvatar: { minWidth: AVATAR_SIZE, minHeight: AVATAR_SIZE, backgroundColor: colors.primarySoft },
  rowAvatarText: { ...typography.secondary, fontWeight: "800", color: colors.primaryStrong },
  body: { flex: 1, gap: space[4] },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: space[8] },
  name: { ...typography.body, flex: 1, fontWeight: "700", color: colors.ink },
  time: { flexShrink: 0 },
  cardTime: { ...typography.secondary, fontWeight: "600", color: colors.accentStrong },
  rowTime: { ...typography.label, fontWeight: "500", color: colors.muted },
  cardMessage: { ...typography.secondary, color: colors.accentStrong },
  message: { flexDirection: "row", alignItems: "center", gap: space[6] },
  tag: { flexShrink: 0, paddingVertical: space[2], paddingHorizontal: space[8], borderRadius: radii[6] },
  botTag: { backgroundColor: colors.primarySoft },
  masterTag: { backgroundColor: colors.ink },
  tagText: { ...typography.label, fontWeight: "800" },
  botTagText: { color: colors.primaryStrong },
  masterTagText: { color: colors.onPrimary },
  messageText: { ...typography.secondary, flex: 1, color: colors.muted },
});
