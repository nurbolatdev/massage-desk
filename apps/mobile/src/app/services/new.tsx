import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppointmentHeader } from "@/components/AppointmentHeader";
import { ServiceForm } from "@/components/ServiceForm";
import { NEW_SERVICE_TITLE } from "@/lib/data/serviceScreen";
import { useOnline } from "@/lib/query/online";
import { colors } from "@/theme";

export default function NewServiceScreen() {
  const router = useRouter();
  const online = useOnline();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/services");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <AppointmentHeader title={NEW_SERVICE_TITLE} onBack={goBack} />
      <ServiceForm service={null} online={online} onDone={goBack} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
});
