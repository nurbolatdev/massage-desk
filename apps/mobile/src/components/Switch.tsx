import { Pressable, StyleSheet, View } from "react-native";

import { colors, radii, space } from "@/theme";

type Props = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

// from the SettingsServiceEdit mockup; hitSlop of space[6] above and below makes the touch area 50 dp
const TRACK_WIDTH = 64;
const TRACK_HEIGHT = 38;
const KNOB_SIZE = 30;

export function Switch({
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
}: Props) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={{ top: space[6], bottom: space[6] }}
      onPress={() => onValueChange(!value)}
      style={[
        styles.track,
        value ? styles.trackOn : styles.trackOff,
        disabled && styles.disabled,
      ]}
    >
      <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: radii.full,
    justifyContent: "center",
  },
  trackOn: { backgroundColor: colors.stoneLight },
  trackOff: { backgroundColor: colors.borderStrong },
  disabled: { opacity: 0.6 },
  knob: {
    position: "absolute",
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  knobOff: { left: space[4] },
  knobOn: { left: TRACK_WIDTH - KNOB_SIZE - space[4] },
});
