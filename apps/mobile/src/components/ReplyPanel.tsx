import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";

import { ErrorBanner } from "@/components/ErrorBanner";
import {
  QUICK_REPLIES,
  REPLY_BOT_PLACEHOLDER,
  REPLY_FIELD_LABEL,
  REPLY_MAX_LENGTH,
  REPLY_OFFLINE_TEXT,
  REPLY_PLACEHOLDER,
  SENDING_LABEL,
  SEND_LABEL,
} from "@/lib/data/conversationView";
import { colors, radii, size, space, typography } from "@/theme";

type Props = {
  text: string;
  onChangeText: (text: string) => void;
  notice: string | null;
  /** A second message, about a quick reply sent after the one in `notice`. */
  refusalNotice?: string | null;
  online: boolean;
  botAnswers: boolean;
  sending: boolean;
  /** The "who answers" switch is in progress. */
  disabled: boolean;
  /** The system keyboard covers the lower part of the screen. */
  keyboardOpen: boolean;
  onSend: () => void;
  onQuickReply: (text: string) => void;
};

// from the Chat mockup
const FIELD_MIN_HEIGHT = 54;
const SEND_SIZE = 54;
const SEND_ICON_SIZE = 22;

const FIELD_LINES = 4;
const FIELD_BORDER = 2;
const FIELD_PADDING_VERTICAL = space[12];
// Shares of the window height that leave room for the messages on a low screen.
const TOP_MAX_SHARE = 0.35;
const FIELD_MAX_SHARE = 0.2;

/** Four lines of text at the system font scale, but no more than a fifth of the window. */
export function replyFieldMaxHeight(fontScale: number, windowHeight: number): number {
  const lines = FIELD_LINES * typography.body.lineHeight * fontScale;
  return Math.min(lines + 2 * (FIELD_PADDING_VERTICAL + FIELD_BORDER), FIELD_MAX_SHARE * windowHeight);
}

export function ReplyPanel({
  text,
  onChangeText,
  notice,
  refusalNotice = null,
  online,
  botAnswers,
  sending,
  disabled,
  keyboardOpen,
  onSend,
  onQuickReply,
}: Props) {
  const [focused, setFocused] = useState(false);
  const { fontScale, height } = useWindowDimensions();
  const blocked = !online || sending || disabled;
  const sendDisabled = blocked || botAnswers || text.trim() === "";
  const editable = !botAnswers && !sending;
  // With text in the field the placeholder is not visible, so the reason is repeated above it.
  const status = !online ? REPLY_OFFLINE_TEXT : botAnswers && text !== "" ? REPLY_BOT_PLACEHOLDER : null;

  return (
    <View style={[styles.panel, keyboardOpen && styles.panelAboveKeyboard]}>
      <ScrollView
        style={[styles.top, { maxHeight: TOP_MAX_SHARE * height }]}
        contentContainerStyle={styles.topContent}
        keyboardShouldPersistTaps="handled"
      >
        {notice !== null ? <ErrorBanner message={notice} /> : null}
        {refusalNotice !== null ? <ErrorBanner message={refusalNotice} /> : null}
        {status !== null ? (
          <Text accessibilityLiveRegion="polite" style={styles.status}>
            {status}
          </Text>
        ) : null}
        {keyboardOpen ? null : (
          <View style={styles.chips}>
            {QUICK_REPLIES.map((reply) => (
              <Pressable
                key={reply}
                accessibilityRole="button"
                accessibilityState={{ disabled: blocked }}
                disabled={blocked}
                onPress={() => onQuickReply(reply)}
                style={({ pressed }) => [styles.chip, blocked && styles.chipDisabled, pressed && styles.pressed]}
              >
                <Text style={styles.chipText}>{reply}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={REPLY_FIELD_LABEL}
          multiline
          maxLength={REPLY_MAX_LENGTH}
          value={text}
          onChangeText={onChangeText}
          placeholder={botAnswers ? REPLY_BOT_PLACEHOLDER : REPLY_PLACEHOLDER}
          placeholderTextColor={colors.muted}
          editable={editable}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.field,
            { maxHeight: replyFieldMaxHeight(fontScale, height) },
            focused && styles.fieldFocused,
            !editable && styles.fieldReadOnly,
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sending ? SENDING_LABEL : SEND_LABEL}
          accessibilityState={{ disabled: sendDisabled, busy: sending }}
          disabled={sendDisabled}
          onPress={onSend}
          style={({ pressed }) => [styles.send, sendDisabled && styles.sendDisabled, pressed && styles.pressed]}
        >
          {sending ? (
            <ActivityIndicator color={colors.neutralFg} />
          ) : (
            <Feather
              name="send"
              size={SEND_ICON_SIZE}
              color={sendDisabled ? colors.neutralFg : colors.onPrimary}
              accessible={false}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexShrink: 1,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: space[10],
    paddingHorizontal: space[12],
    paddingBottom: space[20],
    gap: space[10],
  },
  panelAboveKeyboard: { paddingBottom: space[10] },
  top: { flexGrow: 0 },
  topContent: { gap: space[10] },
  status: { ...typography.secondary, color: colors.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[8] },
  chip: {
    minHeight: size.iconButton,
    justifyContent: "center",
    paddingHorizontal: space[14],
    borderWidth: 2,
    borderColor: colors.onPrimaryMuted,
    borderRadius: radii.full,
    backgroundColor: colors.primaryFaint,
  },
  chipDisabled: { opacity: 0.6 },
  chipText: { ...typography.secondary, fontWeight: "600", color: colors.primaryStrong },
  pressed: { opacity: 0.8 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[8] },
  field: {
    ...typography.body,
    flex: 1,
    minHeight: FIELD_MIN_HEIGHT,
    paddingVertical: FIELD_PADDING_VERTICAL,
    paddingHorizontal: space[14],
    borderWidth: FIELD_BORDER,
    borderColor: colors.line,
    borderRadius: radii[16],
    backgroundColor: colors.bg,
    color: colors.ink,
  },
  fieldFocused: { borderColor: colors.primary },
  fieldReadOnly: { color: colors.muted },
  send: {
    width: SEND_SIZE,
    height: SEND_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii[16],
    backgroundColor: colors.primary,
  },
  sendDisabled: { backgroundColor: colors.disabledBg },
});
