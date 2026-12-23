import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { PRESSED_OPACITY } from "@/components/pressed";
import { WAITING_HINT, waitingTitle } from "@/lib/data/chats";
import { colors, radii, size, space, typography } from "@/theme";

// Sizes from the Main mockup.
const CIRCLE_SIZE = 36;
const ALERT_ICON_SIZE = 20;
const CHEVRON_SIZE = 22;

export function WaitingBanner({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.circle}>
        <Feather name="alert-circle" size={ALERT_ICON_SIZE} color={colors.onPrimary} accessible={false} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{waitingTitle(count)}</Text>
        <Text style={styles.hint}>{WAITING_HINT}</Text>
      </View>
      <Feather name="chevron-right" size={CHEVRON_SIZE} color={colors.accentStrong} accessible={false} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[12],
    paddingVertical: space[14],
    paddingHorizontal: space[16],
    minHeight: size.buttonSecondary,
    borderRadius: radii[18],
    backgroundColor: colors.accentSoft,
  },
  circle: {
    width: CIRCLE_SIZE,
    height: CIRCLE_SIZE,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  texts: { flex: 1 },
  title: { ...typography.body, fontWeight: "700", color: colors.accentStrong },
  hint: { ...typography.secondary, color: colors.accentStrong },
  pressed: { opacity: PRESSED_OPACITY },
});
