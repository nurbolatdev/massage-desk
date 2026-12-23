import { useEffect, useRef, useState } from "react";
import { localDay } from "@massage-desk/shared";
import { Check, CircleAlert, MessageSquare, RefreshCw, WifiOff } from "lucide-react";

import { FilterChips } from "@/components/FilterChips";
import { PageMain } from "@/components/PageMain";
import { PageSkeleton } from "@/components/PageSkeleton";
import { StateCard } from "@/components/StateCard";
import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { loadErrorText } from "@/lib/data/calendar";
import { SHOW_MORE, blockView, uniqueById } from "@/lib/data/clients";
import {
  CONVERSATIONS_EMPTY,
  CONVERSATIONS_LOAD_FAILED,
  CONVERSATIONS_MORE_FAILED,
  CONVERSATIONS_OFFLINE_TEXT,
  CONVERSATIONS_OFFLINE_TITLE,
  CONVERSATIONS_REFRESH_FAILED,
  CONVERSATIONS_TITLE,
  CONVERSATION_FILTER_LABEL,
  type Conversation,
  type ConversationFilter,
  conversationFilters,
} from "@/lib/data/conversations";
import { useConversations, useConversationsSummary, useTimeZone } from "@/lib/data/hooks";
import { RETRY_LABEL } from "@/lib/data/rescheduleTime";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/useNow";
import { useOnline } from "@/lib/useOnline";

import { ConversationList } from "./ConversationList";
import { ConversationView } from "./ConversationView";

/** Focuses the name and brings the whole panel on screen: in a narrow window it is below the list. */
function showPicked(name: HTMLHeadingElement | null) {
  name?.focus({ preventScroll: true });
  name?.closest("section")?.scrollIntoView({ block: "nearest" });
}

/** Conversations with filters, paging and empty/offline/error states, the picked one alongside. */
export function ConversationsPage() {
  const [filter, setFilter] = useState<ConversationFilter>("all");
  // The row itself, so the conversation stays open when it leaves the filtered list.
  const [selected, setSelected] = useState<Conversation | null>(null);
  const selectedId = selected?.id ?? null;
  const nameRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (selectedId) showPicked(nameRef.current);
  }, [selectedId]);
  // The effect does not run for the same row, so pressing it again shows the conversation here.
  const select = (conversation: Conversation) => {
    if (conversation.id === selectedId) showPicked(nameRef.current);
    else setSelected(conversation);
  };
  const conversations = useConversations(filter);
  const summary = useConversationsSummary();
  const online = useOnline();
  const timeZone = useTimeZone();
  const now = useNow();
  const today = timeZone ? localDay(now, timeZone) : undefined;
  const cardRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const filterRef = useRef(filter);
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);

  const pages = conversations.data?.pages;
  const rows = pages ? uniqueById(pages) : [];
  const showPanel = rows.length > 0 || selected !== null;
  const view = blockView({
    hasData: conversations.data !== undefined,
    error: conversations.error,
    paused: conversations.fetchStatus === "paused",
  });

  const loadMore = async () => {
    if (conversations.isFetchingNextPage || !online) return;
    const requested = filter;
    const result = await conversations.fetchNextPage();
    const active = document.activeElement;
    const focusFree = active === null || active === document.body || active === moreRef.current;
    if (!result.isError && !result.hasNextPage && filterRef.current === requested && focusFree) {
      cardRef.current?.focus();
    }
  };

  const body = () => {
    if (view === "loading") return <PageSkeleton bare />;
    if (view === "offline") {
      return (
        <StateCard
          bare
          icon={WifiOff}
          title={CONVERSATIONS_OFFLINE_TITLE}
          text={CONVERSATIONS_OFFLINE_TEXT}
        />
      );
    }
    if (view === "error") {
      return (
        <StateCard
          bare
          icon={CircleAlert}
          title={CONVERSATIONS_LOAD_FAILED}
          text={loadErrorText(conversations.error)}
          action={
            <Button type="button" variant="secondary" onClick={() => void conversations.refetch()}>
              <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
              {RETRY_LABEL}
            </Button>
          }
        />
      );
    }
    return (
      <>
        {conversations.isRefetchError && !conversations.isFetching && (
          <p role="status" className="border-b border-divider px-14 py-12 text-secondary text-danger">
            {CONVERSATIONS_REFRESH_FAILED}
          </p>
        )}
        {rows.length === 0 ? (
          <StateCard
            bare
            icon={filter === "waiting" ? Check : MessageSquare}
            {...CONVERSATIONS_EMPTY[filter]}
          />
        ) : (
          <ConversationList
            conversations={rows}
            today={today}
            selectedId={selectedId}
            onSelect={select}
          />
        )}
      </>
    );
  };

  return (
    <PageMain>
      <h1 className="text-title text-ink">{CONVERSATIONS_TITLE}</h1>
      <div className="flex flex-wrap items-start gap-16">
        <div
          className={cn(
            "flex min-w-0 grow basis-panel-basis flex-col items-start gap-12",
            !showPanel && "max-w-content",
          )}
        >
          <section
            ref={cardRef}
            tabIndex={-1}
            aria-label={CONVERSATIONS_TITLE}
            className="w-full overflow-hidden rounded-16 border border-line bg-surface"
          >
            <div className="border-b border-line p-14">
              <FilterChips
                label={CONVERSATION_FILTER_LABEL}
                options={conversationFilters(summary.isError ? undefined : summary.data?.waiting)}
                value={filter}
                onChange={setFilter}
              />
            </div>
            {body()}
          </section>
          {conversations.hasNextPage && (
            <Button
              type="button"
              variant="secondary"
              ref={moreRef}
              aria-disabled={conversations.isFetchingNextPage || !online}
              className="aria-disabled:bg-disabled-bg aria-disabled:text-neutral-fg aria-disabled:border-disabled-bg"
              onClick={() => void loadMore()}
            >
              {SHOW_MORE}
            </Button>
          )}
          {conversations.isFetchNextPageError && (
            <p role="alert" className="text-secondary text-danger">
              {CONVERSATIONS_MORE_FAILED}
            </p>
          )}
        </div>
        {showPanel && (
          <ConversationView conversation={selected} today={today} nameRef={nameRef} />
        )}
      </div>
    </PageMain>
  );
}
