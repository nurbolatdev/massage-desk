import type { components } from "@massage-desk/api-types";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";

type Api = ReturnType<typeof createApi>;

export type OverviewStats = components["schemas"]["OverviewStatsResponse"];
export type PeriodTotals = components["schemas"]["PeriodTotalsResponse"];
export type ActivityStats = components["schemas"]["ActivityStatsResponse"];
export type StatsPeriod = OverviewStats["period"];

export type KpiTone = "good" | "attention" | "neutral";

/** One dashboard card; `value: null` means no data, `tone` colours the note. */
export type Kpi = {
  label: string;
  value: string | null;
  note: string | null;
  tone: KpiTone;
};

export const NO_DATA = "нет данных";

export function fetchOverviewStats(
  api: Api,
  period: StatsPeriod,
  date?: string,
): Promise<OverviewStats> {
  return unwrap(
    api.GET("/stats/overview", {
      params: { query: date === undefined ? { period } : { period, date } },
    }),
  );
}

export function fetchActivityStats(
  api: Api,
  period: StatsPeriod,
  date?: string,
): Promise<ActivityStats> {
  return unwrap(
    api.GET("/stats/activity", {
      params: { query: date === undefined ? { period } : { period, date } },
    }),
  );
}
