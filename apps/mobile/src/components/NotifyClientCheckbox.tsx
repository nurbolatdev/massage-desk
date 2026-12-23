import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NOTIFY_LABEL, NOTIFY_LOCKED_HINT, notifyText } from "@/lib/data/notifyClient";
import { colors, radii, size, space, typography } from "@/theme";

import { PRESSED_OPACITY } from "./pressed";

type Props = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  /** The choice has already been sent and can no longer change. */
  locked?: boolean;
};

// from the Reschedule mockup; the whole card is the touch target
const BOX_SIZE = 26;
const CHECK_SIZE = 20;

export function NotifyClientCheckbox({ value, onValueChange, disabled = false, locked = false }: Props) {
  const inactive = disabled || locked;
  const hint = locked ? NOTIFY_LOCKED_HINT : notifyText(value);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={NOTIFY_LABEL}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled: inactive }}
      disabled={inactive}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.box, value ? styles.boxOn : styles.boxOff, inactive && styles.disabled]}>
        {value ? <Feather name="check" size={CHECK_SIZE} color={colors.onPrimary} accessible={false} /> : null}
      </View>
      <View style={styles.texts}>
        <Text style={styles.label}>{NOTIFY_LABEL}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[12],
    paddingVertical: space[12],
    paddingHorizontal: space[14],
    minHeight: size.iconButton,
    borderRadius: radii[16],
    backgroundColor: colors.surface,
  },
  pressed: { opacity: PRESSED_OPACITY },
  disabled: { opacity: 0.6 },
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    borderRadius: radii[6],
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  boxOff: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  texts: { flex: 1 },
  label: { ...typography.body, fontWeight: "600", color: colors.ink },
  hint: { ...typography.secondary, color: colors.muted },
});
