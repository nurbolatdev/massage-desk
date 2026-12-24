import { useRef, useState } from "react";
import { localDay } from "@massage-desk/shared";
import { Activity, CircleAlert, RefreshCw, WifiOff } from "lucide-react";

import { PageMain } from "@/components/PageMain";
import { PageSkeleton } from "@/components/PageSkeleton";
import { StateCard } from "@/components/StateCard";
import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { loadErrorText } from "@/lib/data/calendar";
import { SHOW_MORE, blockView, uniqueById } from "@/lib/data/clients";
import { useTimeZone } from "@/lib/data/hooks";
import { RETRY_LABEL } from "@/lib/data/rescheduleTime";
import { useWebhookDeliveries } from "@/lib/data/webhookHooks";
import {
  REFRESH,
  REFRESHING,
  SYSTEM_SUBTITLE,
  SYSTEM_TITLE,
  WEBHOOKS_EMPTY_TEXT,
  WEBHOOKS_EMPTY_TITLE,
  WEBHOOKS_LABEL,
  WEBHOOKS_LOAD_FAILED,
  WEBHOOKS_MORE_FAILED,
  WEBHOOKS_OFFLINE_TEXT,
  WEBHOOKS_OFFLINE_TITLE,
  WEBHOOKS_REFRESH_FAILED,
  webhookRow,
  webhookStatus,
} from "@/lib/data/webhooks";
import { useNow } from "@/lib/useNow";
import { useOnline } from "@/lib/useOnline";

import { WebhookLogTable } from "./WebhookLogTable";
import { WebhookStatusCard } from "./WebhookStatusCard";

const INACTIVE =
  "aria-disabled:bg-disabled-bg aria-disabled:text-neutral-fg aria-disabled:border-disabled-bg";

/** State of the WhatsApp webhook and the log of its deliveries. */
export function SystemPage() {
  const deliveries = useWebhookDeliveries();
  const online = useOnline();
  const timeZone = useTimeZone();
  const now = useNow();
  const today = timeZone ? localDay(now, timeZone) : undefined;
  // Only a refresh asked for by the user changes the button; polling stays silent.
  const [refreshing, setRefreshing] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const pages = deliveries.data?.pages;
  const rows = pages ? uniqueById(pages) : [];
  const status = webhookStatus(rows, now);
  const view = blockView({
    hasData: deliveries.data !== undefined,
    error: deliveries.error,
    paused: deliveries.fetchStatus === "paused",
  });
  const refreshBlocked = !online || refreshing || deliveries.isFetchingNextPage;

  const refresh = async () => {
    if (refreshBlocked) return;
    setRefreshing(true);
    await deliveries.refetch({ cancelRefetch: false });
    setRefreshing(false);
  };

  const loadMore = async () => {
    // A next page requested now would cancel the refresh.
    if (deliveries.isFetchingNextPage || refreshing || !online) return;
    const result = await deliveries.fetchNextPage();
    const active = document.activeElement;
    const focusFree = active === null || active === document.body || active === moreRef.current;
    // The button goes away with the last page.
    if (!result.isError && !result.hasNextPage && focusFree) cardRef.current?.focus();
  };

  const body = () => {
    if (view === "loading") return <PageSkeleton bare />;
    if (view === "offline") {
      return (
        <StateCard
          bare
          icon={WifiOff}
          title={WEBHOOKS_OFFLINE_TITLE}
          text={WEBHOOKS_OFFLINE_TEXT}
        />
      );
    }
    if (view === "error") {
      return (
        <StateCard
          bare
          icon={CircleAlert}
          title={WEBHOOKS_LOAD_FAILED}
          text={loadErrorText(deliveries.error)}
          action={
            <Button type="button" variant="secondary" onClick={() => void deliveries.refetch()}>
              <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
              {RETRY_LABEL}
            </Button>
          }
        />
      );
    }
    if (rows.length === 0) {
      return (
        <StateCard bare icon={Activity} title={WEBHOOKS_EMPTY_TITLE} text={WEBHOOKS_EMPTY_TEXT} />
      );
    }
    return <WebhookLogTable rows={rows.map((delivery) => webhookRow(delivery, today))} />;
  };

  return (
    <PageMain>
      <div className="flex flex-wrap items-center justify-between gap-14">
        <div>
          <h1 className="text-title text-ink">{SYSTEM_TITLE}</h1>
          <p className="text-body font-normal text-muted">{SYSTEM_SUBTITLE}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          aria-disabled={refreshBlocked}
          className={INACTIVE}
          onClick={() => void refresh()}
        >
          <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
          {refreshing ? REFRESHING : REFRESH}
        </Button>
      </div>
      {deliveries.isRefetchError && !deliveries.isFetching && (
        <p role="status" className="text-secondary text-danger">
          {WEBHOOKS_REFRESH_FAILED}
        </p>
      )}
      {status !== null && <WebhookStatusCard status={status} />}
      <section
        ref={cardRef}
        tabIndex={-1}
        aria-label={WEBHOOKS_LABEL}
        className="flex w-full min-w-0 flex-col items-start gap-14 rounded-16 border border-line bg-surface p-20"
      >
        <h2 className="text-subtitle text-ink">{WEBHOOKS_LABEL}</h2>
        <div className="w-full">{body()}</div>
        {deliveries.hasNextPage && (
          <Button
            type="button"
            variant="secondary"
            ref={moreRef}
            aria-disabled={deliveries.isFetchingNextPage || refreshing || !online}
            className={INACTIVE}
            onClick={() => void loadMore()}
          >
            {SHOW_MORE}
          </Button>
        )}
        {deliveries.isFetchNextPageError && (
          <p role="alert" className="text-secondary text-danger">
            {WEBHOOKS_MORE_FAILED}
          </p>
        )}
      </section>
    </PageMain>
  );
}
