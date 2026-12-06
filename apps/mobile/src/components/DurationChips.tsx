import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { chunk } from "@/lib/data/newBooking";
import { durationA11y, durationColumns } from "@/lib/data/serviceScreen";
import { colors, radii, space, typography } from "@/theme";

export const DURATION_CHIP_HEIGHT = 52; // from the SettingsServiceEdit mockup

type Props = {
  title: string;
  choices: number[];
  value: number | null;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  error?: string;
};

export function DurationChips({ title, choices, value, onChange, disabled = false, error }: Props) {
  const { fontScale } = useWindowDimensions();
  const columns = durationColumns(fontScale);

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      <View style={styles.grid}>
        {chunk(choices, columns).map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((minutes) => {
              const selected = minutes === value;
              return (
                <Pressable
                  key={minutes}
                  accessibilityRole="button"
                  accessibilityLabel={durationA11y(minutes)}
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => onChange(minutes)}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.text, selected && styles.textSelected]}>{minutes}</Text>
                </Pressable>
              );
            })}
            {Array.from({ length: columns - row.length }, (_, pad) => (
              <View key={`pad-${pad}`} style={styles.pad} />
            ))}
          </View>
        ))}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[6] },
  heading: { ...typography.body, fontWeight: "700", color: colors.ink },
  grid: { gap: space[6] },
  row: { flexDirection: "row", gap: space[6] },
  pad: { flex: 1 },
  chip: {
    flex: 1,
    minHeight: DURATION_CHIP_HEIGHT,
    borderRadius: radii[14],
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: { backgroundColor: colors.ink },
  text: { ...typography.body, fontWeight: "700", color: colors.ink },
  textSelected: { color: colors.onPrimary },
  error: { ...typography.body, color: colors.danger },
});
