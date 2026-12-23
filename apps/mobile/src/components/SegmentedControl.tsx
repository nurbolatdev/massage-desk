import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radii, size, space, typography } from "@/theme";
import { PRESSED_OPACITY } from "./pressed";

interface Option<T extends string> {
  value: T;
  label: string;
  /** Fill of the selected segment, as on the Chat mockup; the label gets the body size. */
  tone?: "primary" | "ink";
}

interface Props<T extends string> {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** Segments share the whole width equally, as on the Chats mockup. */
  fill?: boolean;
  /** Nothing can be switched, the current value stays readable. */
  disabled?: boolean;
}

// from the CalendarMonth mockup; hitSlop of space[2] above and below makes the touch area 48 dp
const SEGMENT_MIN_HEIGHT = 44;

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  fill = false,
  disabled = false,
}: Props<T>) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        const { tone } = option;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            hitSlop={{ top: space[2], bottom: space[2] }}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.segment,
              fill && styles.segmentFill,
              selected && styles.selected,
              selected && tone !== undefined && { backgroundColor: colors[tone] },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.label,
                selected && styles.labelSelected,
                fill && styles.labelFill,
                tone !== undefined && styles.labelTone,
                tone !== undefined && selected && styles.labelToneSelected,
                disabled && !selected && styles.labelDisabled,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    backgroundColor: colors.segmentBg,
    borderRadius: radii[14],
    padding: space[4],
  },
  segment: {
    minHeight: SEGMENT_MIN_HEIGHT,
    paddingHorizontal: space[16],
    borderRadius: radii[10],
    alignItems: "center",
    justifyContent: "center",
  },
  segmentFill: { flex: 1, minHeight: size.iconButton, paddingHorizontal: space[4] },
  selected: { backgroundColor: colors.surface },
  pressed: { opacity: PRESSED_OPACITY },
  label: { ...typography.secondary, fontWeight: "600", color: colors.muted },
  labelSelected: { fontWeight: "700", color: colors.ink },
  labelFill: { fontWeight: "700", color: colors.ink, textAlign: "center" },
  labelTone: { ...typography.body, fontWeight: "700", color: colors.ink },
  labelToneSelected: { color: colors.onPrimary },
  labelDisabled: { color: colors.neutralFg },
});
