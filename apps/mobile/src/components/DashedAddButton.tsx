import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text } from "react-native";

import { PRESSED_OPACITY } from "@/components/pressed";
import { colors, radii, size, space, typography } from "@/theme";

// from the Settings mockups
const ADD_ICON_SIZE = 20;

type Props = {
  label: string;
  onPress: () => void;
};

/** Dashed full-width "add" button used under settings lists. */
export function DashedAddButton({ label, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.add, pressed && styles.addPressed]}
    >
      <Feather name="plus" size={ADD_ICON_SIZE} color={colors.primaryStrong} accessible={false} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  add: {
    minHeight: size.buttonSecondary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[8],
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.borderDashed,
    borderRadius: radii[16],
  },
  addPressed: { opacity: PRESSED_OPACITY },
  addText: { ...typography.body, fontWeight: "700", color: colors.primaryStrong },
});
