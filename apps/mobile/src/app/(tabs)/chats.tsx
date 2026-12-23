import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/Button";
import { ChatRow, WaitingChatCard } from "@/components/ChatRow";
import { ChatsEmpty } from "@/components/ChatsEmpty";
import { ErrorBanner } from "@/components/ErrorBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RefreshFailedBanner } from "@/components/RefreshFailedBanner";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Surface } from "@/components/Surface";
import { LOADING_LABEL } from "@/lib/data/appointmentCard";
import { useConversations } from "@/lib/data/conversationHooks";
import {
  ALL_CHATS_LABEL,
  CHATS_EMPTY_TEXT,
  CHATS_EMPTY_TITLE,
  CHATS_FILTER_LABEL,
  CHATS_OFFLINE_EMPTY_TEXT,
  CHATS_REFRESH_FAILED_TITLE,
  CHATS_TITLE,
  MORE_FAILED_TEXT,
  NO_WAITING_TEXT,
  NO_WAITING_TITLE,
  REST_HEADING,
  SHOW_MORE_LABEL,
  WAITING_HEADING,
  chatRow,
  chatsListState,
  chatsOfflineText,
  helpFilterLabel,
} from "@/lib/data/chatsList";
import { RETRY_LABEL } from "@/lib/data/todayState";
import { formatTime } from "@/lib/format";
import { useOnline } from "@/lib/query/online";
import { useNow } from "@/lib/time/useNow";
import { colors, radii, space, typography } from "@/theme";

type Filter = "all" | "help";

// from the Chats mockup
const SKELETON_ROWS = [0, 1, 2, 3, 4];
const SKELETON_HEIGHT = 72;

export default function ChatsScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const now = useNow();
  const online = useOnline();
  const chats = useConversations();
  const { conversations = [], timeZone } = chats;
  const state = chatsListState({
    online,
    hasData: chats.hasData,
    error: chats.error,
    appointmentsError: chats.refreshError,
  });
  const savedAt =
    timeZone !== undefined && chats.dataUpdatedAt > 0 ? formatTime(new Date(chats.dataUpdatedAt), timeZone) : null;

  const view = (waiting: boolean) =>
    timeZone === undefined
      ? []
      : conversations.filter((c) => c.waiting === waiting).map((c) => chatRow(c, now, timeZone));
  const waiting = view(true);
  const rest = view(false);
  const empty = filter === "all" ? conversations.length === 0 : waiting.length === 0;
  // Waiting chats come first, so a further page can hold more of them only if all loaded ones wait.
  const showMore = chats.hasMore && (filter === "all" || rest.length === 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {CHATS_TITLE}
        </Text>
        <SegmentedControl<Filter>
          fill
          accessibilityLabel={CHATS_FILTER_LABEL}
          options={[
            { value: "all", label: ALL_CHATS_LABEL },
            { value: "help", label: helpFilterLabel(waiting.length) },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {state.view === "offlineEmpty" && <OfflineBanner savedAt={null} text={CHATS_OFFLINE_EMPTY_TEXT} />}
        {state.view === "error" && state.errorText !== null && (
          <View style={styles.errorBox}>
            <ErrorBanner message={state.errorText} />
            {state.canRetry && <Button label={RETRY_LABEL} onPress={chats.refetch} />}
          </View>
        )}
        {state.view === "list" && state.showOfflineBanner && (
          <OfflineBanner savedAt={savedAt} text={chatsOfflineText(savedAt)} />
        )}
        {state.view === "list" && state.refreshFailed && (
          <RefreshFailedBanner savedAt={savedAt} title={CHATS_REFRESH_FAILED_TITLE} onRetry={chats.refetch} />
        )}
        {state.view === "loading" && (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={LOADING_LABEL} style={styles.skeleton}>
            {SKELETON_ROWS.map((row) => (
              <View key={row} style={styles.skeletonBlock} />
            ))}
          </View>
        )}
        {state.view === "list" && (
          <>
            {waiting.length > 0 && (
              <>
                <Text accessibilityRole="header" style={[styles.heading, styles.waitingHeading]}>
                  {WAITING_HEADING}
                </Text>
                {waiting.map((chat) => (
                  <WaitingChatCard key={chat.id} chat={chat} />
                ))}
              </>
            )}
            {filter === "all" && rest.length > 0 && (
              <>
                {waiting.length > 0 && (
                  <Text accessibilityRole="header" style={[styles.heading, styles.restHeading]}>
                    {REST_HEADING}
                  </Text>
                )}
                <Surface style={styles.card}>
                  {rest.map((chat, index) => (
                    <ChatRow key={chat.id} chat={chat} divider={index > 0} />
                  ))}
                </Surface>
              </>
            )}
            {empty && filter === "all" && <ChatsEmpty title={CHATS_EMPTY_TITLE} text={CHATS_EMPTY_TEXT} />}
            {empty && filter === "help" && <ChatsEmpty title={NO_WAITING_TITLE} text={NO_WAITING_TEXT} />}
            {showMore && (
              <View style={styles.more}>
                {chats.moreFailed && (
                  <Text accessibilityLiveRegion="polite" style={styles.moreFailed}>
                    {MORE_FAILED_TEXT}
                  </Text>
                )}
                <Button
                  label={chats.loadingMore ? LOADING_LABEL : SHOW_MORE_LABEL}
                  variant="outline"
                  disabled={!online || chats.fetching}
                  onPress={() => void chats.loadMore()}
                />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingTop: space[24], paddingHorizontal: space[20], paddingBottom: space[12], gap: space[14] },
  title: { ...typography.title, letterSpacing: -0.5, color: colors.ink },
  content: { flexGrow: 1, paddingHorizontal: space[16], paddingBottom: space[24], gap: space[10] },
  errorBox: { gap: space[12] },
  skeleton: { gap: space[10] },
  skeletonBlock: { height: SKELETON_HEIGHT, borderRadius: radii[18], backgroundColor: colors.segmentBg },
  heading: { ...typography.body, fontWeight: "800", marginHorizontal: space[4] },
  waitingHeading: { marginTop: space[4], color: colors.accentStrong },
  restHeading: { marginTop: space[10], color: colors.ink },
  card: { borderRadius: radii[18], overflow: "hidden" },
  more: { gap: space[8] },
  moreFailed: { ...typography.secondary, color: colors.dangerStrong, textAlign: "center" },
});
