import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { callPhone } from "@/lib/contact";
import { BACK_LABEL } from "@/lib/data/appointmentCard";
import { ANSWERS_GROUP_LABEL, ANSWERS_LABEL, BOT_ANSWERS, MASTER_ANSWERS } from "@/lib/data/conversationView";
import { CALL_LABEL } from "@/lib/data/todayState";
import { colors, radii, size, space, typography } from "@/theme";
import { PRESSED_OPACITY } from "./pressed";
import { SegmentedControl } from "./SegmentedControl";

// from the Chat mockup
const CALL_BUTTON_SIZE = 52;
const BACK_ICON_SIZE = 26;
const CALL_ICON_SIZE = 22;

const ANSWERS_OPTIONS = [
  { value: "bot", label: BOT_ANSWERS, tone: "primary" },
  { value: "master", label: MASTER_ANSWERS, tone: "ink" },
] as const;

interface Props {
  title: string;
  subtitle: string | null;
  /** Without a phone there is no call button. */
  phone: string | null;
  /** Without it the row with the switch is hidden. */
  answers: { humanMode: boolean; disabled: boolean; onChange: (humanMode: boolean) => void } | null;
  onBack: () => void;
}

export function ChatHeader({ title, subtitle, phone, answers, onBack }: Props) {
  return (
    <View style={styles.header}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={BACK_LABEL}
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Feather name="chevron-left" size={BACK_ICON_SIZE} color={colors.ink} accessible={false} />
        </Pressable>
        <View style={styles.texts}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {title}
          </Text>
          {subtitle !== null && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        {phone !== null && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={CALL_LABEL}
            onPress={() => void callPhone(phone)}
            style={({ pressed }) => [styles.call, pressed && styles.pressed]}
          >
            <Feather name="phone" size={CALL_ICON_SIZE} color={colors.primaryStrong} accessible={false} />
          </Pressable>
        )}
      </View>
      {answers !== null && (
        <View style={styles.answers}>
          <Text style={styles.answersLabel}>{ANSWERS_LABEL}</Text>
          <View style={styles.switch}>
            <SegmentedControl
              fill
              accessibilityLabel={ANSWERS_GROUP_LABEL}
              options={ANSWERS_OPTIONS}
              value={answers.humanMode ? "master" : "bot"}
              disabled={answers.disabled}
              onChange={(value) => answers.onChange(value === "master")}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingTop: space[14],
    paddingHorizontal: space[12],
    paddingBottom: space[12],
    gap: space[12],
  },
  top: { flexDirection: "row", alignItems: "center", gap: space[6] },
  back: { width: size.iconButton, height: size.iconButton, alignItems: "center", justifyContent: "center" },
  texts: { flex: 1 },
  title: { ...typography.body, fontWeight: "700", color: colors.ink },
  subtitle: { ...typography.label, fontWeight: "500", color: colors.muted },
  call: {
    width: CALL_BUTTON_SIZE,
    height: CALL_BUTTON_SIZE,
    borderRadius: radii[16],
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  answers: { flexDirection: "row", alignItems: "center", gap: space[10], paddingHorizontal: space[6] },
  answersLabel: { ...typography.secondary, fontWeight: "600", color: colors.muted },
  switch: { flex: 1 },
  pressed: { opacity: PRESSED_OPACITY },
});
