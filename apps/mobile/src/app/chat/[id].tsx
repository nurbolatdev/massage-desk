import { useMemo } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Button } from "@/components/Button";
import { ChatHeader } from "@/components/ChatHeader";
import { ChatMessages } from "@/components/ChatMessages";
import { AnswersNotice, WindowClosedNotice } from "@/components/ChatNotices";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { ErrorBanner } from "@/components/ErrorBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RefreshFailedBanner } from "@/components/RefreshFailedBanner";
import { ReplyPanel } from "@/components/ReplyPanel";
import { ShowMore } from "@/components/ShowMore";
import { BACK_LABEL, LOADING_LABEL } from "@/lib/data/appointmentCard";
import { useChangeHumanMode, useConversation } from "@/lib/data/conversationHooks";
import {
  CHAT_FALLBACK_TITLE,
  CHAT_NOT_FOUND_TEXT,
  CHAT_NOT_FOUND_TITLE,
  CHAT_OFFLINE_EMPTY_TEXT,
  CHAT_REFRESH_FAILED_TITLE,
  MODE_FAILED_TEXT,
  OLDER_FAILED_TEXT,
  REPEAT_NO,
  REPEAT_TEXT,
  REPEAT_TITLE,
  REPEAT_YES,
  REPLY_OFFLINE_TEXT,
  SHOW_OLDER_LABEL,
  answersNotice,
  chatHeader,
  chatOfflineText,
  conversationState,
  messageRows,
  windowNotice,
} from "@/lib/data/conversationView";
import { replyNotices } from "@/lib/data/reply";
import { useReply } from "@/lib/data/replyHooks";
import { RETRY_LABEL } from "@/lib/data/todayState";
import { formatTime } from "@/lib/format";
import { useOnline } from "@/lib/query/online";
import { useNow } from "@/lib/time/useNow";
import { useKeyboardVisible } from "@/lib/useKeyboardVisible";
import { colors, radii, space, typography } from "@/theme";

const SKELETON_BUBBLES = [0, 1, 2, 3];
const SKELETON_HEIGHT = 72;
const SKELETON_WIDTH = "82%";

export default function ChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const id = typeof params.id === "string" ? params.id : "";
  const now = useNow();
  const online = useOnline();
  const keyboardOpen = useKeyboardVisible();
  const chat = useConversation(id);
  const change = useChangeHumanMode(id);
  const { messages, timeZone, notFound } = chat;
  const state = conversationState({
    online,
    hasData: chat.hasData,
    error: chat.error,
    appointmentsError: chat.refreshError,
  });
  const savedAt =
    timeZone !== undefined && chat.dataUpdatedAt > 0 ? formatTime(new Date(chat.dataUpdatedAt), timeZone) : null;
  // Formatting the dates of a long history is too costly to repeat on every render.
  const rows = useMemo(
    () => (messages === undefined || timeZone === undefined ? [] : messageRows(messages, now, timeZone)),
    [messages, now, timeZone],
  );

  // A chat that is gone can still be in the cached list; nothing of it is shown.
  const conversation = notFound ? undefined : chat.conversation;
  const reply = useReply(id, conversation, messages);
  const header =
    conversation === undefined
      ? { title: CHAT_FALLBACK_TITLE, subtitle: null }
      : chatHeader(conversation, chat.nextAppointmentAt, now, timeZone);
  const humanMode = change.isPending ? change.variables : (conversation?.humanMode ?? false);
  const modeFailed = conversation !== undefined && change.isError && conversation.humanMode !== change.variables;
  // The keyboard leaves little room, so the "who answers" plate gives its place to the messages.
  const answers = conversation === undefined || keyboardOpen ? null : answersNotice(humanMode, chat.botEnabled);
  const hasPanel = conversation !== undefined && state.view === "list";
  // A reply on its way keeps the panel: it shows that the sending is not over.
  const closedNotice = hasPanel && !reply.sending ? windowNotice(conversation, now, reply.windowRefused) : null;
  const canReply = hasPanel && closedNotice === null;
  // A question that can no longer be answered is dropped, so that it does not come back later.
  if (!canReply && reply.repeat !== null) reply.cancelRepeat();
  const notices = replyNotices(reply.outcome, reply.typedOutcome, closedNotice !== null, reply.typedLast);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/chats");
  };

  const body = () => {
    if (notFound) {
      return (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.notFound}>
            <Text style={styles.notFoundTitle}>{CHAT_NOT_FOUND_TITLE}</Text>
            <Text style={styles.notFoundText}>{CHAT_NOT_FOUND_TEXT}</Text>
            <Button label={BACK_LABEL} variant="outline" onPress={goBack} />
          </View>
        </ScrollView>
      );
    }
    if (state.view === "list") {
      return (
        <ChatMessages
          rows={rows}
          status={
            state.showOfflineBanner ? (
              <OfflineBanner savedAt={savedAt} text={chatOfflineText(savedAt)} />
            ) : state.refreshFailed ? (
              <RefreshFailedBanner savedAt={savedAt} title={CHAT_REFRESH_FAILED_TITLE} onRetry={chat.refetch} />
            ) : null
          }
          older={
            chat.hasMore ? (
              <ShowMore
                label={SHOW_OLDER_LABEL}
                failedText={chat.moreFailed ? OLDER_FAILED_TEXT : null}
                loading={chat.loadingMore}
                disabled={!online || chat.fetching}
                onPress={() => void chat.loadMore()}
              />
            ) : null
          }
        />
      );
    }
    return (
      <ScrollView contentContainerStyle={styles.content}>
        {state.view === "loading" && (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={LOADING_LABEL} style={styles.skeleton}>
            {SKELETON_BUBBLES.map((bubble) => (
              <View key={bubble} style={[styles.skeletonBubble, bubble % 2 === 1 && styles.skeletonRight]} />
            ))}
          </View>
        )}
        {state.view === "offlineEmpty" && <OfflineBanner savedAt={null} text={CHAT_OFFLINE_EMPTY_TEXT} />}
        {state.view === "error" && state.errorText !== null && (
          <View style={styles.errorBox}>
            <ErrorBanner message={state.errorText} />
            {state.canRetry && <Button label={RETRY_LABEL} onPress={chat.refetch} />}
          </View>
        )}
      </ScrollView>
    );
  };

  return (
    // Around the header too: in the "height" mode it keeps its first height, and the header grows after the load.
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ChatHeader
          title={header.title}
          subtitle={header.subtitle}
          phone={conversation?.clientPhone ?? null}
          answers={
            conversation === undefined
              ? null
              : {
                  humanMode,
                  disabled: !online || change.isPending || reply.sending,
                  onChange: (next) => {
                    Keyboard.dismiss();
                    change.mutate(next);
                  },
                }
          }
          onBack={goBack}
        />
        <SafeAreaView style={[styles.inner, hasPanel && styles.innerPanel]} edges={keyboardOpen ? [] : ["bottom"]}>
          <View style={styles.body}>
            {(modeFailed || answers !== null) && (
              <View style={styles.top}>
                {modeFailed && <ErrorBanner message={MODE_FAILED_TEXT} />}
                {answers !== null && <AnswersNotice text={answers} />}
              </View>
            )}
            {body()}
          </View>
          {hasPanel &&
            (closedNotice !== null ? (
              <View style={styles.panel}>
                {notices.notice !== null && <ErrorBanner message={notices.notice} />}
                {notices.refusalNotice !== null && <ErrorBanner message={notices.refusalNotice} />}
                <WindowClosedNotice notice={closedNotice} />
              </View>
            ) : (
              <ReplyPanel
                text={reply.fieldText}
                onChangeText={reply.setDraft}
                notice={notices.notice}
                refusalNotice={notices.refusalNotice}
                online={online}
                botAnswers={!humanMode && chat.botEnabled !== false}
                sending={reply.sending}
                disabled={change.isPending}
                keyboardOpen={keyboardOpen}
                onSend={() => {
                  Keyboard.dismiss();
                  reply.send(reply.fieldText, false);
                }}
                onQuickReply={(text) => reply.send(text, true)}
              />
            ))}
        </SafeAreaView>
        {/* Mounted only with a question: its text would vanish while the sheet closes. */}
        {canReply && reply.repeat !== null && (
          <ConfirmSheet
            visible
            title={REPEAT_TITLE}
            text={REPEAT_TEXT[reply.repeat]}
            confirmLabel={REPEAT_YES}
            cancelLabel={REPEAT_NO}
            confirmDisabled={!online || change.isPending}
            error={online ? undefined : REPLY_OFFLINE_TEXT}
            onConfirm={reply.confirmRepeat}
            onCancel={reply.cancelRepeat}
          />
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.surface },
  inner: { flex: 1, backgroundColor: colors.bg },
  innerPanel: { backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.bg },
  top: { paddingTop: space[10], paddingHorizontal: space[14], gap: space[10] },
  content: { flexGrow: 1, paddingVertical: space[12], paddingHorizontal: space[14], gap: space[10] },
  panel: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: space[14],
    paddingHorizontal: space[14],
    paddingBottom: space[20],
    gap: space[12],
  },
  errorBox: { gap: space[12] },
  skeleton: { gap: space[10] },
  skeletonBubble: {
    alignSelf: "flex-start",
    width: SKELETON_WIDTH,
    height: SKELETON_HEIGHT,
    borderRadius: radii[18],
    backgroundColor: colors.segmentBg,
  },
  skeletonRight: { alignSelf: "flex-end" },
  notFound: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: space[12] },
  notFoundTitle: { ...typography.titleS, color: colors.ink, textAlign: "center" },
  notFoundText: { ...typography.body, color: colors.muted, textAlign: "center" },
});
