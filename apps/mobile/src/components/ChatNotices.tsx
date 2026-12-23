import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import type { WindowNotice } from "@/lib/data/conversationView";
import { colors, radii, space, typography } from "@/theme";

// Icon sizes from the Chat and ChatClosedWindow mockups.
const ALERT_ICON_SIZE = 18;
const LOCK_ICON_SIZE = 22;

/** Says that the master is the one to answer. */
export function AnswersNotice({ text }: { text: string }) {
  return (
    // The banner appears after switching, so the screen reader announces it.
    <View accessibilityLiveRegion="polite" style={[styles.box, styles.answers]}>
      <Feather name="alert-circle" size={ALERT_ICON_SIZE} color={colors.warningIcon} accessible={false} />
      <Text style={[styles.text, styles.answersText]}>{text}</Text>
    </View>
  );
}

/** Explains why free text cannot be sent after the 24-hour window. */
export function WindowClosedNotice({ notice }: { notice: WindowNotice }) {
  return (
    <View style={[styles.box, styles.closed]}>
      <Feather name="lock" size={LOCK_ICON_SIZE} color={colors.infoStrong} accessible={false} />
      <Text style={[styles.text, styles.closedText]}>
        {notice.before}
        <Text style={styles.strong}>{notice.strong}</Text>
        {notice.after}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    paddingHorizontal: space[14],
    borderRadius: radii[14],
  },
  answers: {
    alignItems: "center",
    gap: space[8],
    paddingVertical: space[10],
    backgroundColor: colors.accentSoft,
  },
  closed: {
    alignItems: "flex-start",
    gap: space[12],
    paddingVertical: space[12],
    backgroundColor: colors.infoSoft,
  },
  text: { ...typography.secondary, flex: 1 },
  answersText: { fontWeight: "600", color: colors.accentStrong },
  closedText: { color: colors.infoStrong },
  strong: { fontWeight: "700" },
});
