import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppointmentHeader } from "@/components/AppointmentHeader";
import {
  EDIT_SERVICE_SOON_TEXT,
  NEW_SERVICE_SOON_TEXT,
  NEW_SERVICE_TITLE,
  SERVICE_TITLE,
} from "@/lib/data/servicesList";
import { colors, space, typography } from "@/theme";

function stringParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

// Temporary until the service editor.
export default function ServiceScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const isNew = stringParam(params.id) === "new";

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/services");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <AppointmentHeader title={isNew ? NEW_SERVICE_TITLE : SERVICE_TITLE} onBack={goBack} />
      <Text style={styles.text}>{isNew ? NEW_SERVICE_SOON_TEXT : EDIT_SERVICE_SOON_TEXT}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  text: { ...typography.body, color: colors.muted, padding: space[16] },
});
