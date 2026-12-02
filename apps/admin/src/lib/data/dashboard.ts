import { formatPeriodRange, formatResponseTime } from "@/lib/format";

import { blockView } from "./clients";
import { formatPrice } from "./services";
import type { ActivityStats, Kpi, KpiTone, OverviewStats, StatsPeriod } from "./stats";

export const OVERVIEW_TITLE = "Обзор";
export const PERIOD_GROUP_LABEL = "Период";

export const PERIODS = [
  ["week", "Неделя"],
  ["month", "Месяц"],
  ["quarter", "Квартал"],
] as const satisfies readonly (readonly [StatsPeriod, string])[];

export const STATS_LOAD_FAILED = "Не удалось загрузить статистику";
export const STATS_OFFLINE_TITLE = "Нет интернета";
export const STATS_OFFLINE_TEXT = "Цифры за период появятся, когда связь вернётся.";
export const EMPTY_PERIOD_TITLE = "За этот период записей нет";
export const EMPTY_PERIOD_TEXT =
  "Выберите другой период или подождите — статистика начнёт копиться с первой записи.";
export const SAME = "столько же";

export const BOT_GOAL_PERCENT = 70;
export const RESPONSE_GOAL_SECONDS = 60;

export type KpiNote = {
  text: string;
  tone: KpiTone;
};

export type DashboardView = "loading" | "error" | "offline" | "empty" | "ready";

const PERIOD_COPY: Record<StatsPeriod, { vs: string; compare: string; previous: string }> = {
  week: {
    vs: "к прошлой неделе",
    compare: "сравнение с прошлой неделей",
    previous: "Прошлая неделя",
  },
  month: {
    vs: "к прошлому месяцу",
    compare: "сравнение с прошлым месяцем",
    previous: "Прошлый месяц",
  },
  quarter: {
    vs: "к прошлому кварталу",
    compare: "сравнение с прошлым кварталом",
    previous: "Прошлый квартал",
  },
};

export function periodLine(stats: Pick<OverviewStats, "period" | "from" | "to">): string {
  return `${formatPeriodRange(stats.from, stats.to)} · ${PERIOD_COPY[stats.period].compare}`;
}

export function previousLabel(period: StatsPeriod): string {
  return PERIOD_COPY[period].previous;
}

export function countNote(current: number, previous: number, period: StatsPeriod): KpiNote {
  const delta = current - previous;
  if (delta > 0) {
    return { text: `+${delta} ${PERIOD_COPY[period].vs}`, tone: "good" };
  }
  if (delta < 0) {
    return { text: `-${Math.abs(delta)} ${PERIOD_COPY[period].vs}`, tone: "neutral" };
  }
  return { text: SAME, tone: "neutral" };
}

export function revenueNote(current: number, previous: number, period: StatsPeriod): KpiNote {
  if (previous > 0) {
    const percent = Math.round(((current - previous) * 100) / previous);
    if (percent > 0) return { text: `+${percent}%`, tone: "good" };
    if (percent < 0) return { text: `-${Math.abs(percent)}%`, tone: "neutral" };
    return { text: SAME, tone: "neutral" };
  }
  const rounded = Math.round(current);
  if (rounded > 0) {
    return { text: `+${formatPrice(rounded)} ${PERIOD_COPY[period].vs}`, tone: "good" };
  }
  return { text: SAME, tone: "neutral" };
}

export function botKpi(percent: number | null): Kpi {
  const goal = `цель ≥ ${BOT_GOAL_PERCENT}%`;
  if (percent === null) {
    return { label: "Записал бот", value: null, note: goal, tone: "neutral" };
  }
  const met = percent >= BOT_GOAL_PERCENT;
  return {
    label: "Записал бот",
    value: `${percent}%`,
    note: `${goal} — ${met ? "выполнено" : "не выполнено"}`,
    tone: met ? "good" : "attention",
  };
}

export function responseKpi(seconds: number | null): Kpi {
  const goal = `цель < ${formatResponseTime(RESPONSE_GOAL_SECONDS)}`;
  if (seconds === null) {
    return { label: "Первый ответ", value: null, note: goal, tone: "neutral" };
  }
  const met = Math.round(seconds) < RESPONSE_GOAL_SECONDS;
  return {
    label: "Первый ответ",
    value: formatResponseTime(seconds),
    note: `${goal} — ${met ? "выполнено" : "не выполнено"}`,
    tone: met ? "good" : "attention",
  };
}

export function noShowKpi(noShows: number, percent: number | null): Kpi {
  return {
    label: "Не пришли",
    value: String(noShows),
    note: percent === null ? null : `${percent}% записей`,
    tone: noShows > 0 ? "attention" : "neutral",
  };
}

export function kpis(overview: OverviewStats, activity: ActivityStats): Kpi[] {
  const { current, previous, period } = overview;
  const count = countNote(current.appointments, previous.appointments, period);
  const revenue = revenueNote(current.revenue, previous.revenue, period);
  return [
    {
      label: "Записей",
      value: String(current.appointments),
      note: count.text,
      tone: count.tone,
    },
    {
      label: "Доход",
      value: formatPrice(Math.round(current.revenue)),
      note: revenue.text,
      tone: revenue.tone,
    },
    botKpi(current.botPercent),
    responseKpi(activity.firstResponse.medianSeconds),
    noShowKpi(current.noShows, current.noShowPercent),
  ];
}

export function dashboardView({
  hasData,
  error,
  paused,
  empty,
}: {
  hasData: boolean;
  error: unknown;
  paused: boolean;
  empty: boolean;
}): DashboardView {
  const view = blockView({ hasData, error, paused });
  if (view === "ready" && empty) return "empty";
  return view;
}
