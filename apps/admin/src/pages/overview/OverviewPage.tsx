import { useRef, useState } from "react";
import { ChartLine, CircleAlert, Download, RefreshCw, WifiOff } from "lucide-react";

import { PageMain } from "@/components/PageMain";
import { StateCard } from "@/components/StateCard";
import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { downloadCsv, toCsv } from "@/lib/csv";
import { loadErrorText } from "@/lib/data/calendar";
import {
  EMPTY_PERIOD_TEXT,
  EMPTY_PERIOD_TITLE,
  OVERVIEW_TITLE,
  PERIODS,
  PERIOD_GROUP_LABEL,
  STATS_LOAD_FAILED,
  STATS_OFFLINE_TEXT,
  STATS_OFFLINE_TITLE,
  dashboardView,
  kpis,
  periodLine,
  previousLabel,
} from "@/lib/data/dashboard";
import { useActivityStats, useOverviewStats } from "@/lib/data/hooks";
import {
  CSV_BUTTON,
  CSV_BUTTON_LABEL,
  overviewCsv,
  overviewCsvFileName,
} from "@/lib/data/overviewCsv";
import type { StatsPeriod } from "@/lib/data/stats";

import { BookingsChart } from "./BookingsChart";
import { BusyHoursHeatmap } from "./BusyHoursHeatmap";
import { ConversionFunnel } from "./ConversionFunnel";
import { KpiCards, KpiCardsSkeleton } from "./KpiCards";
import { ReportsSkeleton } from "./ReportCard";
import { ServiceRevenue } from "./ServiceRevenue";

/** Dashboard of a week, month or quarter; numbers are counted by the server. */
export function OverviewPage() {
  const [period, setPeriod] = useState<StatsPeriod>("week");
  const [date, setDate] = useState<string | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const overview = useOverviewStats(period, date);
  const activity = useActivityStats(period, date);
  const overviewData = overview.data;
  const activityData = activity.data;
  const error = overview.error ?? activity.error;
  const view = dashboardView({
    hasData: overviewData !== undefined && activityData !== undefined,
    error,
    paused: overview.fetchStatus === "paused" || activity.fetchStatus === "paused",
    empty: overviewData?.current.appointments === 0,
  });

  const csvReady = view === "ready" && overviewData !== undefined && activityData !== undefined;

  const pick = (next: StatsPeriod) => {
    setPeriod(next);
    setDate(undefined);
  };

  const retry = () => {
    headingRef.current?.focus();
    void overview.refetch();
    void activity.refetch();
  };

  return (
    <PageMain>
      <div className="flex flex-wrap items-end justify-between gap-16">
        <div className="flex flex-col gap-4">
          <h1 ref={headingRef} tabIndex={-1} className="text-title text-ink">{OVERVIEW_TITLE}</h1>
          {overviewData && (
            <p className="text-body font-normal text-muted">{periodLine(overviewData)}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-10">
          <div
            role="group"
            aria-label={PERIOD_GROUP_LABEL}
            className="flex flex-wrap rounded-10 bg-segment-bg p-4"
          >
            {PERIODS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={period === id}
                onClick={() => pick(id)}
                className={`h-target rounded-8 px-14 text-body ${period === id ? "bg-surface font-bold" : "font-semibold"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            aria-label={CSV_BUTTON_LABEL}
            className={csvReady ? undefined : "invisible"}
            aria-hidden={csvReady ? undefined : "true"}
            tabIndex={csvReady ? undefined : -1}
            disabled={!csvReady}
            onClick={() => {
              if (csvReady) {
                downloadCsv(
                  overviewCsvFileName(overviewData),
                  toCsv(overviewCsv(overviewData, activityData)),
                );
              }
            }}
          >
            <Download size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
            {CSV_BUTTON}
          </Button>
        </div>
      </div>

      {view === "loading" && (
        <>
          <KpiCardsSkeleton />
          <ReportsSkeleton />
        </>
      )}
      {view === "error" && (
        <StateCard
          icon={CircleAlert}
          title={STATS_LOAD_FAILED}
          text={loadErrorText(error)}
          action={
            <Button type="button" variant="secondary" onClick={retry}>
              <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
              Повторить
            </Button>
          }
        />
      )}
      {view === "offline" && (
        <StateCard icon={WifiOff} title={STATS_OFFLINE_TITLE} text={STATS_OFFLINE_TEXT} />
      )}
      {view === "empty" && overviewData && (
        <StateCard
          icon={ChartLine}
          title={EMPTY_PERIOD_TITLE}
          text={EMPTY_PERIOD_TEXT}
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                headingRef.current?.focus();
                setDate(overviewData.previousFrom);
              }}
            >
              {previousLabel(period)}
            </Button>
          }
        />
      )}
      {view === "ready" && overviewData && activityData && (
        <>
          <KpiCards items={kpis(overviewData, activityData)} />
          <div className="grid cols-chart gap-16">
            <BookingsChart period={overviewData.period} days={overviewData.days} />
            <ServiceRevenue
              services={overviewData.services}
              repeatClients={overviewData.repeatClients}
            />
          </div>
          <div className="grid cols-chart gap-16">
            <BusyHoursHeatmap busyHours={activityData.busyHours} />
            <ConversionFunnel funnel={activityData.funnel} />
          </div>
        </>
      )}
    </PageMain>
  );
}
