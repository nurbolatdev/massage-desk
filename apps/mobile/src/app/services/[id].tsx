import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppointmentHeader } from "@/components/AppointmentHeader";
import { Button } from "@/components/Button";
import { ErrorBanner } from "@/components/ErrorBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ServiceForm } from "@/components/ServiceForm";
import { LOADING_LABEL } from "@/lib/data/appointmentCard";
import { useAllServices } from "@/lib/data/hooks";
import {
  BACK_TO_LIST_LABEL,
  GONE_TEXT,
  GONE_TITLE,
  LOAD_FAILED_TEXT,
  LOAD_OFFLINE_TEXT,
  SAVE_OFFLINE_TEXT,
  SERVICE_TITLE,
} from "@/lib/data/serviceScreen";
import { FORBIDDEN_TEXT, RETRY_LABEL, todayState } from "@/lib/data/todayState";
import { useOnline } from "@/lib/query/online";
import { colors, radii, size, space, typography } from "@/theme";

const PLACEHOLDERS = [0, 1, 2];

export default function EditServiceScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const id = typeof params.id === "string" ? params.id : "";
  const online = useOnline();
  const services = useAllServices();
  const service = services.data?.find((s) => s.id === id);
  const state = todayState({
    online,
    hasData: services.data !== undefined,
    error: services.error,
    appointmentsError: null,
  });

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const form =
    state.view === "list" && service !== undefined ? (
      <View style={styles.flex}>
        {state.showOfflineBanner && (
          <View style={styles.banner}>
            <OfflineBanner savedAt={null} text={SAVE_OFFLINE_TEXT} />
          </View>
        )}
        <ServiceForm key={service.id} service={service} online={online} onDone={goBack} />
      </View>
    ) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <AppointmentHeader title={SERVICE_TITLE} onBack={goBack} />
      {form ?? (
        <ScrollView contentContainerStyle={styles.content}>
          {state.view === "loading" && (
            <View accessible accessibilityLabel={LOADING_LABEL} style={styles.content}>
              {PLACEHOLDERS.map((n) => (
                <View key={n} style={styles.placeholder} />
              ))}
            </View>
          )}
          {state.view === "offlineEmpty" && <OfflineBanner savedAt={null} text={LOAD_OFFLINE_TEXT} />}
          {state.view === "error" && (
            <>
              <ErrorBanner message={state.errorText === FORBIDDEN_TEXT ? FORBIDDEN_TEXT : LOAD_FAILED_TEXT} />
              {state.canRetry && <Button label={RETRY_LABEL} variant="outline" onPress={() => void services.refetch()} />}
            </>
          )}
          {state.view === "list" && (
            <View style={styles.gone}>
              <Text style={styles.goneTitle}>{GONE_TITLE}</Text>
              <Text style={styles.goneText}>{GONE_TEXT}</Text>
              <Button label={BACK_TO_LIST_LABEL} variant="outline" onPress={goBack} />
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  banner: { paddingTop: space[4], paddingHorizontal: space[16] },
  content: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[16], paddingBottom: space[24], gap: space[12] },
  placeholder: { height: size.field, borderRadius: radii[16], backgroundColor: colors.segmentBg },
  gone: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: space[12] },
  goneTitle: { ...typography.titleS, color: colors.ink, textAlign: "center" },
  goneText: { ...typography.body, color: colors.muted, textAlign: "center" },
});
