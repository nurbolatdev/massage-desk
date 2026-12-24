import { type Ref, type RefObject, useEffect, useRef } from "react";
import { CircleAlert, RefreshCw, WifiOff } from "lucide-react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PageSkeleton } from "@/components/PageSkeleton";
import { StateCard } from "@/components/StateCard";
import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { loadErrorText } from "@/lib/data/calendar";
import { blockView, clientName } from "@/lib/data/clients";
import {
  CONVERSATIONS_OFFLINE_TITLE,
  CONVERSATION_LABEL,
  type Conversation,
  MODE_FAILED,
  MESSAGES_EARLIER,
  MESSAGES_EMPTY,
  MESSAGES_LABEL,
  MESSAGES_LOAD_FAILED,
  MESSAGES_MORE_FAILED,
  MESSAGES_OFFLINE_TEXT,
  MESSAGES_REFRESH_FAILED,
  PICK_CONVERSATION,
  botDisabledNotice,
  conversationSubtitle,
  messageRows,
} from "@/lib/data/conversations";
import {
  useChangeHumanMode,
  useConversation,
  useConversationMessages,
  useRequestedHumanMode,
  useSettings,
} from "@/lib/data/hooks";
import {
  REPEAT_CANCEL_LABEL,
  REPEAT_CONFIRM_LABEL,
  REPEAT_TEXT,
  REPEAT_TITLE,
  replyNotices,
  windowClosedNotice,
} from "@/lib/data/reply";
import { useReply } from "@/lib/data/replyHooks";
import { RETRY_LABEL } from "@/lib/data/rescheduleTime";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/useNow";
import { useOnline } from "@/lib/useOnline";

import { AnswerSwitch } from "./AnswerSwitch";
import { ClientAppointments } from "./ClientAppointments";
import { MessageList } from "./MessageList";
import { ReplyPanel } from "./ReplyPanel";

type ConversationViewProps = {
  /** The row picked in the list, shown until the conversation itself is loaded. */
  conversation: Conversation | null;
  today: string | undefined;
  nameRef?: Ref<HTMLHeadingElement>;
};

/** One conversation: who answers it, its message history and the reply. */
export function ConversationView({ conversation, today, nameRef }: ConversationViewProps) {
  return (
    <section
      aria-label={CONVERSATION_LABEL}
      className={cn(
        "min-w-0 grow-999 basis-chat-basis rounded-16 border border-line bg-surface",
        conversation && "sticky top-0 flex h-chat max-h-screen flex-col overflow-x-hidden overflow-y-auto",
      )}
    >
      {conversation === null ? (
        <p className="p-20 text-body text-muted">{PICK_CONVERSATION}</p>
      ) : (
        <OpenConversation
          key={conversation.id}
          conversation={conversation}
          today={today}
          nameRef={nameRef}
        />
      )}
    </section>
  );
}

function OpenConversation({
  conversation,
  today,
  nameRef,
}: ConversationViewProps & { conversation: Conversation }) {
  // A failure here is not shown: the row already has the header, and the messages report trouble.
  const current = useConversation(conversation.id).data ?? conversation;
  const now = useNow();
  const online = useOnline();
  const settings = useSettings();
  const change = useChangeHumanMode(conversation.id);
  const requested = useRequestedHumanMode(conversation.id);
  const switching = requested !== undefined;
  const humanMode = requested ?? current.humanMode;
  // A lost answer may still have switched the server: the refresh then clears the error.
  const reached = change.isError && current.humanMode === change.variables;
  const failed = change.isError && !reached;
  const { reset } = change;
  // Forgotten for good, so a later switch elsewhere does not bring the old error back.
  useEffect(() => {
    if (reached) reset();
  }, [reached, reset]);
  const notice = botDisabledNotice(humanMode, settings.data?.botEnabled);

  // One history for both the list and the reply: a second query would double the polling.
  const query = useConversationMessages(conversation.id);
  const messages = query.data?.pages.flat();
  const reply = useReply(current, messages);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const botAnswers = !humanMode && settings.data?.botEnabled !== false;
  const closedNotice = windowClosedNotice(current.windowClosesAt, now, reply.windowRefused);

  const showSending = () => {
    fieldRef.current?.focus();
    // In the reversed column zero is the newest message.
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };
  const confirmRepeat = () => {
    // The connection, the mode or the window may have changed while the question was open.
    if (!online || switching || botAnswers || closedNotice !== null) reply.cancelRepeat();
    else if (reply.confirmRepeat()) showSending();
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-10 border-b border-line px-20 py-14">
        <div className="min-w-0">
          <h2 ref={nameRef} tabIndex={-1} className="break-words text-subtitle text-ink">
            {clientName({ name: current.clientName, phone: current.clientPhone })}
          </h2>
          <p className="text-secondary font-normal text-muted">
            {conversationSubtitle(current, now)}
          </p>
        </div>
        <AnswerSwitch
          humanMode={humanMode}
          disabled={!online || switching || reply.sending}
          onChange={(next) => change.mutate(next)}
        />
      </div>
      <ClientAppointments clientId={current.clientId} today={today} />
      {failed && (
        <p role="alert" className="border-b border-divider px-14 py-12 text-secondary text-danger">
          {MODE_FAILED}
        </p>
      )}
      {notice !== null && (
        <p className="flex items-center gap-8 bg-accent-soft px-20 py-10 text-secondary text-accent-strong">
          <CircleAlert
            size={icon.banner}
            strokeWidth={icon.stroke}
            aria-hidden="true"
            className="shrink-0 text-warning-icon"
          />
          {notice}
        </p>
      )}
      <History query={query} scrollRef={scrollRef} today={today} />
      {messages !== undefined && (
        <ReplyPanel
          text={reply.fieldText}
          onChangeText={reply.setDraft}
          notices={replyNotices(reply.attempts, messages, closedNotice !== null)}
          closedNotice={closedNotice}
          online={online}
          botAnswers={botAnswers}
          sending={reply.sending}
          sent={reply.outcome === "sent"}
          disabled={switching}
          onSend={() => {
            if (reply.send(reply.fieldText)) showSending();
          }}
          fieldRef={fieldRef}
        />
      )}
      <ConfirmDialog
        open={reply.asking}
        onOpenChange={(open) => {
          if (!open) reply.cancelRepeat();
        }}
        title={REPEAT_TITLE}
        text={REPEAT_TEXT}
        confirmLabel={REPEAT_CONFIRM_LABEL}
        cancelLabel={REPEAT_CANCEL_LABEL}
        onConfirm={confirmRepeat}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          fieldRef.current?.focus();
        }}
      />
    </>
  );
}

function History({
  query,
  scrollRef,
  today,
}: {
  query: ReturnType<typeof useConversationMessages>;
  scrollRef: RefObject<HTMLDivElement | null>;
  today: string | undefined;
}) {
  const online = useOnline();
  const moreRef = useRef<HTMLButtonElement>(null);
  const view = blockView({
    hasData: query.data !== undefined,
    error: query.error,
    paused: query.fetchStatus === "paused",
  });
  const rows = query.data ? messageRows(query.data.pages, today) : [];

  const loadEarlier = async () => {
    if (query.isFetchingNextPage || !online) return;
    const result = await query.fetchNextPage();
    const active = document.activeElement;
    const focusFree = active === null || active === document.body || active === moreRef.current;
    if (!result.isError && !result.hasNextPage && focusFree) scrollRef.current?.focus();
  };

  if (view !== "ready") {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        {view === "loading" && <PageSkeleton bare />}
        {view === "offline" && (
          <StateCard
            bare
            icon={WifiOff}
            title={CONVERSATIONS_OFFLINE_TITLE}
            text={MESSAGES_OFFLINE_TEXT}
          />
        )}
        {view === "error" && (
          <StateCard
            bare
            icon={CircleAlert}
            title={MESSAGES_LOAD_FAILED}
            text={loadErrorText(query.error)}
            action={
              <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
                <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
                {RETRY_LABEL}
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <>
      {query.isRefetchError && !query.isFetching && (
        <p role="status" className="border-b border-divider px-14 py-12 text-secondary text-danger">
          {MESSAGES_REFRESH_FAILED}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="min-h-0 flex-1 p-20 text-body text-muted">{MESSAGES_EMPTY}</p>
      ) : (
        // Reversed column with a single child: opens at the newest message and keeps the place
        // when older ones are added above, while the reading order stays as it is in the DOM.
        <div
          ref={scrollRef}
          tabIndex={0}
          role="group"
          aria-label={MESSAGES_LABEL}
          className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-bg-page p-20 -outline-offset-3"
        >
          <div className="flex flex-col gap-10">
            {query.hasNextPage && (
              <Button
                type="button"
                variant="secondary"
                size="small"
                ref={moreRef}
                aria-disabled={query.isFetchingNextPage || !online}
                className="no-scroll-anchor self-center aria-disabled:border-disabled-bg aria-disabled:bg-disabled-bg aria-disabled:text-neutral-fg"
                onClick={() => void loadEarlier()}
              >
                {MESSAGES_EARLIER}
              </Button>
            )}
            {query.isFetchNextPageError && (
              <p role="alert" className="self-center text-secondary text-danger">
                {MESSAGES_MORE_FAILED}
              </p>
            )}
            <MessageList rows={rows} />
          </div>
        </div>
      )}
    </>
  );
}
