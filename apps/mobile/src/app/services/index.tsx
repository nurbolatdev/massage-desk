import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppointmentHeader } from "@/components/AppointmentHeader";
import { Button } from "@/components/Button";
import { DashedAddButton } from "@/components/DashedAddButton";
import { ErrorBanner } from "@/components/ErrorBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RefreshFailedBanner } from "@/components/RefreshFailedBanner";
import { ServiceRow } from "@/components/ServiceRow";
import { LOADING_LABEL } from "@/lib/data/appointmentCard";
import { useAllServices } from "@/lib/data/hooks";
import {
  ADD_SERVICE_LABEL,
  SERVICES_EMPTY_TEXT,
  SERVICES_OFFLINE_EMPTY_TEXT,
  SERVICES_OFFLINE_TEXT,
  SERVICES_REFRESH_FAILED_TITLE,
  SERVICES_TITLE,
  servicesListState,
} from "@/lib/data/servicesList";
import { RETRY_LABEL } from "@/lib/data/todayState";
import { useOnline } from "@/lib/query/online";
import { colors, radii, size, space, typography } from "@/theme";

export default function ServicesListScreen() {
  const router = useRouter();
  const online = useOnline();
  const { data, error, refetch } = useAllServices();
  const state = servicesListState({ online, hasData: data !== undefined, error, appointmentsError: error });

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/settings");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <AppointmentHeader title={SERVICES_TITLE} onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        {state.view === "offlineEmpty" && <OfflineBanner savedAt={null} text={SERVICES_OFFLINE_EMPTY_TEXT} />}
        {state.view === "error" && state.errorText !== null && (
          <View style={styles.errorBox}>
            <ErrorBanner message={state.errorText} />
            {state.canRetry && <Button label={RETRY_LABEL} onPress={refetch} />}
          </View>
        )}
        {state.view === "list" && state.showOfflineBanner && (
          <OfflineBanner savedAt={null} text={SERVICES_OFFLINE_TEXT} />
        )}
        {state.view === "list" && state.refreshFailed && (
          <RefreshFailedBanner savedAt={null} title={SERVICES_REFRESH_FAILED_TITLE} onRetry={refetch} />
        )}
        {state.view === "loading" && (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={LOADING_LABEL} style={styles.skeleton}>
            <View style={styles.skeletonBlock} />
            <View style={styles.skeletonBlock} />
            <View style={styles.skeletonBlock} />
          </View>
        )}
        {state.view === "list" && data?.length === 0 && <Text style={styles.empty}>{SERVICES_EMPTY_TEXT}</Text>}
        {state.view === "list" &&
          data?.map((service) => (
            <ServiceRow
              key={service.id}
              service={service}
              onPress={() => router.push({ pathname: "/services/[id]", params: { id: service.id } })}
            />
          ))}
        <DashedAddButton label={ADD_SERVICE_LABEL} onPress={() => router.push("/services/new")} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[16], paddingBottom: space[24], gap: space[12] },
  errorBox: { gap: space[12] },
  empty: { ...typography.secondary, color: colors.muted },
  skeleton: { gap: space[12] },
  skeletonBlock: {
    minHeight: size.iconButton + 2 * space[10],
    borderRadius: radii[18],
    backgroundColor: colors.segmentBg,
  },
});
