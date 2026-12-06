import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { PressableSurface } from "@/components/Surface";
import type { Service } from "@/lib/data/services";
import { serviceLine } from "@/lib/data/services";
import { HIDDEN_SERVICE_TEXT, serviceRowLabel } from "@/lib/data/servicesList";
import { colors, radii, size, space, typography } from "@/theme";

// from the SettingsServices mockup
const HIDDEN_OPACITY = 0.8;
const CHEVRON_SIZE = 20;

type Props = {
  service: Service;
  onPress: () => void;
};

/** One service in the list: name, length and price; a hidden service is dimmed and says the bot does not offer it. */
export function ServiceRow({ service, onPress }: Props) {
  const hidden = !service.active;
  return (
    <PressableSurface
      accessibilityRole="button"
      accessibilityLabel={serviceRowLabel(service)}
      onPress={onPress}
      style={styles.row}
    >
      <View style={[styles.text, hidden && styles.textHidden]}>
        <Text style={styles.name}>{service.name}</Text>
        <Text style={styles.line}>{serviceLine(service)}</Text>
        {hidden && <Text style={styles.hidden}>{HIDDEN_SERVICE_TEXT}</Text>}
      </View>
      <Feather name="chevron-right" size={CHEVRON_SIZE} color={colors.muted} accessible={false} />
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[12],
    paddingVertical: space[10],
    paddingLeft: space[16],
    paddingRight: space[12],
    borderRadius: radii[18],
  },
  text: { flex: 1, minHeight: size.iconButton, justifyContent: "center", gap: space[2] },
  textHidden: { opacity: HIDDEN_OPACITY },
  name: { ...typography.body, fontWeight: "700", color: colors.ink },
  line: { ...typography.secondary, color: colors.muted },
  hidden: { ...typography.secondary, fontWeight: "700", color: colors.neutralStrong },
});
