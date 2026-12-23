import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/Button";
import { LOADING_LABEL } from "@/lib/data/appointmentCard";
import { colors, space, typography } from "@/theme";

type Props = {
  label: string;
  failedText: string | null;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
};

export function ShowMore({ label, failedText, loading, disabled, onPress }: Props) {
  return (
    <View style={styles.more}>
      {failedText !== null && (
        <Text accessibilityLiveRegion="polite" style={styles.moreFailed}>
          {failedText}
        </Text>
      )}
      <Button label={loading ? LOADING_LABEL : label} variant="outline" disabled={disabled} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  more: { gap: space[8] },
  moreFailed: { ...typography.secondary, color: colors.dangerStrong, textAlign: "center" },
});
