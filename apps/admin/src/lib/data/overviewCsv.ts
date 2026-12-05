import type { CsvCell, CsvRow } from "@/lib/csv";
import { formatDateNumeric } from "@/lib/format";

import { OVERVIEW_TITLE } from "./dashboard";
import {
  BOT_SERIES,
  DAILY_TITLE,
  DAY_COLUMN,
  FUNNEL_TITLE,
  HEATMAP_TITLE,
  MANUAL_SERIES,
  REPEAT_TITLE,
  SERVICES_TITLE,
  TOTAL_COLUMN,
  funnelRows,
  heatmap,
  hourText,
} from "./reports";
import { NO_DATA, type ActivityStats, type OverviewStats } from "./stats";

export const CSV_BUTTON = "CSV";
export const CSV_BUTTON_LABEL = "Скачать CSV";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function overviewCsvFileName(overview: Pick<OverviewStats, "from" | "to">): string {
  if (!ISO_DAY.test(overview.from) || !ISO_DAY.test(overview.to)) {
    return "massage-desk-overview.csv";
  }
  return `massage-desk-overview-${overview.from}-${overview.to}.csv`;
}

function orNoData(n: number | null): CsvCell {
  return n === null ? NO_DATA : n;
}

function rounded(n: number | null): CsvCell {
  return n === null ? NO_DATA : Math.round(n);
}

/**
 * One sheet of the loaded period, the sections in the order of the page.
 * Missing values are written as "нет данных", money in whole tenge.
 */
export function overviewCsv(overview: OverviewStats, activity: ActivityStats): CsvRow[] {
  const { current, previous } = overview;
  const map = heatmap(activity.busyHours);
  const { funnel } = activity;
  return [
    [OVERVIEW_TITLE],
    ["Часовой пояс", overview.timeZone],
    [],
    ["Итоги"],
    ["Показатель", "Период", "Предыдущий период"],
    ["С", formatDateNumeric(overview.from), formatDateNumeric(overview.previousFrom)],
    ["По", formatDateNumeric(overview.to), formatDateNumeric(overview.previousTo)],
    ["Записей", current.appointments, previous.appointments],
    ["Записал бот", current.botAppointments, previous.botAppointments],
    ["Вручную", current.manualAppointments, previous.manualAppointments],
    ["Записал бот, %", orNoData(current.botPercent), orNoData(previous.botPercent)],
    ["Визиты", current.visits, previous.visits],
    ["Не пришли", current.noShows, previous.noShows],
    ["Не пришли, %", orNoData(current.noShowPercent), orNoData(previous.noShowPercent)],
    ["Доход, ₸", Math.round(current.revenue), Math.round(previous.revenue)],
    [
      "Первый ответ, сек",
      rounded(activity.firstResponse.medianSeconds),
      rounded(activity.firstResponse.previousMedianSeconds),
    ],
    [],
    [DAILY_TITLE],
    ["Дата", BOT_SERIES, MANUAL_SERIES, TOTAL_COLUMN],
    ...overview.days.map((d): CsvRow => [formatDateNumeric(d.day), d.bot, d.manual, d.bot + d.manual]),
    [],
    [SERVICES_TITLE],
    ["Услуга", "Длительность, мин", "Записей", "Доход, ₸"],
    ...overview.services.map(
      (s): CsvRow => [s.name, s.durationMin, s.appointments, Math.round(s.revenue)],
    ),
    [],
    [REPEAT_TITLE],
    ["Клиентов", "Повторных", "Повторные, %"],
    [
      overview.repeatClients.clients,
      overview.repeatClients.repeatClients,
      orNoData(overview.repeatClients.percent),
    ],
    [],
    [HEATMAP_TITLE],
    [DAY_COLUMN, ...map.hours.map(hourText)],
    ...map.rows.map((r): CsvRow => [r.title, ...r.cells.map((c) => c.count)]),
    [],
    [FUNNEL_TITLE],
    ["Шаг", "Количество"],
    ...funnelRows(funnel).map((r): CsvRow => [r.label, r.value]),
    ["Конверсия, %", orNoData(funnel.conversionPercent)],
    ["Передано мастеру", funnel.handedToMaster],
  ];
}
