import { StyleSheet, Text, View } from "react-native";

import { BrandMark } from "@/components/BrandLogo";
import { colors, space, typography } from "@/theme";

// same size as on the TodayEmpty mockup
const EMPTY_MARK_SIZE = 120;

/** What the chat list shows when there is nothing in it. */
export function ChatsEmpty({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.box}>
      <BrandMark size={EMPTY_MARK_SIZE} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[14], paddingHorizontal: space[20] },
  title: { ...typography.titleS, color: colors.ink, textAlign: "center" },
  text: { ...typography.body, color: colors.muted, textAlign: "center" },
});
