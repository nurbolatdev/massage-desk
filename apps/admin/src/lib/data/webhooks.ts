import type { components } from "@massage-desk/api-types";
import { nextDay } from "@massage-desk/shared";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { formatDayMonthAbbr, NBSP } from "@/lib/format";

import { YESTERDAY_LABEL } from "./conversations";

type Api = ReturnType<typeof createApi>;

export type WebhookDelivery = components["schemas"]["WebhookDeliveryResponse"];

export const WEBHOOKS_PAGE_SIZE = 20;
export const WEBHOOKS_REFRESH_MS = 30_000;

export const SYSTEM_TITLE = "Система";
export const SYSTEM_SUBTITLE = "Состояние WhatsApp и журнал вебхуков";
export const REFRESH = "Обновить";
export const REFRESHING = "Обновляется";
export const WEBHOOK_STATUS_LABEL = "Вебхук WhatsApp";
export const WEBHOOKS_LABEL = "Вебхуки WhatsApp";
export const WEBHOOK_COLUMNS = {
  time: "Время",
  kind: "Тип",
  signature: "Подпись",
  status: "Обработка",
  duration: "мс",
} as const;
export const WEBHOOKS_EMPTY_TITLE = "Событий пока нет";
export const WEBHOOKS_EMPTY_TEXT = "Когда WhatsApp пришлёт первое событие, оно появится здесь.";
export const WEBHOOKS_OFFLINE_TITLE = "Нет интернета";
export const WEBHOOKS_OFFLINE_TEXT = "Журнал появится, когда связь вернётся.";
export const WEBHOOKS_LOAD_FAILED = "Не удалось загрузить журнал";
export const WEBHOOKS_REFRESH_FAILED =
  "Не удалось обновить журнал. Данные могут быть устаревшими.";
export const WEBHOOKS_MORE_FAILED =
  "Не удалось загрузить старые события. Нажмите «Показать ещё», чтобы попробовать снова.";

/** One page of the log, newest first; `before` is the id of the oldest loaded delivery. */
export function fetchWebhookDeliveries(
  api: Api,
  before: string | undefined,
): Promise<WebhookDelivery[]> {
  return unwrap(
    api.GET("/admin/webhook-deliveries", {
      params: {
        query: { limit: WEBHOOKS_PAGE_SIZE, ...(before === undefined ? {} : { before }) },
      },
    }),
  );
}

/** Cursor of the next older page, or `undefined` when the last page is short. */
export function nextWebhooksCursor(last: readonly WebhookDelivery[]): string | undefined {
  if (last.length < WEBHOOKS_PAGE_SIZE) return undefined;
  return last[last.length - 1]?.id;
}

export type ChipTone = "success" | "danger" | "neutral" | "info";

export interface Chip {
  label: string;
  tone: ChipTone;
}

export interface WebhookRow {
  id: string;
  time: string;
  kind: string;
  signature: Chip;
  status: Chip;
  reason: string | null;
  duration: string;
}

const STATUS_CHIP: Record<WebhookDelivery["status"], Chip> = {
  received: { label: "Получено", tone: "info" },
  processed: { label: "Обработано", tone: "success" },
  duplicate: { label: "Повтор", tone: "neutral" },
  rejected: { label: "Отклонено", tone: "neutral" },
  failed: { label: "Ошибка", tone: "danger" },
};

// `null`: the signature column already says it.
const REASONS = new Map<string, string | null>([
  ["app_secret_not_set", "нет секрета"],
  ["body_too_large", "больше 3 МБ"],
  ["invalid_json", "не JSON"],
  ["nul_character", "недопустимый символ"],
  ["missing_signature", null],
  ["invalid_signature", null],
]);

/** `receivedAt` already carries the master's offset; `today` is the master's day, when known. */
function deliveryTime(receivedAt: string, today: string | undefined): string {
  const day = receivedAt.slice(0, 10);
  const time = receivedAt.slice(11, 19);
  if (today !== undefined) {
    if (day === today) return time;
    if (nextDay(day) === today) return `${YESTERDAY_LABEL} ${time}`;
  }
  return `${formatDayMonthAbbr(day)} ${time}`;
}

function deliveryKind({ kind, detail, signatureValid }: WebhookDelivery): string {
  if (kind === "other") return "другое событие";
  if (kind === "unknown") {
    return signatureValid ? "не удалось прочитать" : "неизвестный источник";
  }
  return detail === null ? kind : `${kind} · ${detail}`;
}

function signatureChip({ signatureValid, error }: WebhookDelivery): Chip {
  if (signatureValid) return { label: "OK", tone: "success" };
  if (error === "missing_signature") return { label: "Нет", tone: "danger" };
  // The server never compared the signature of these requests.
  if (error === "app_secret_not_set" || error === "body_too_large") {
    return { label: "Не проверена", tone: "neutral" };
  }
  return { label: "Неверная", tone: "danger" };
}

/** Known codes have a text; anything else is an exception class, shown without its package. */
function deliveryReason(error: string | null): string | null {
  if (error === null) return null;
  const known = REASONS.get(error);
  return known === undefined ? error.slice(error.lastIndexOf(".") + 1) : known;
}

function deliveryDuration(durationMs: number | null): string {
  if (durationMs === null) return "—";
  return String(durationMs).replace(/\B(?=(\d{3})+$)/g, NBSP);
}

export function webhookRow(delivery: WebhookDelivery, today: string | undefined): WebhookRow {
  return {
    id: delivery.id,
    time: deliveryTime(delivery.receivedAt, today),
    kind: deliveryKind(delivery),
    signature: signatureChip(delivery),
    status: STATUS_CHIP[delivery.status],
    reason: deliveryReason(delivery.error),
    duration: deliveryDuration(delivery.durationMs),
  };
}

export interface WebhookStatus extends Chip {
  text: string;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "только что", "2 мин назад", "3 ч назад"; the calendar day once more than 24 hours passed. */
function ago(receivedAt: string, now: Date): string {
  const passed = now.getTime() - Date.parse(receivedAt);
  if (passed < MINUTE_MS) return "только что";
  if (passed < HOUR_MS) return `${Math.floor(passed / MINUTE_MS)}${NBSP}мин назад`;
  if (passed <= DAY_MS) return `${Math.floor(passed / HOUR_MS)}${NBSP}ч назад`;
  return formatDayMonthAbbr(receivedAt.slice(0, 10));
}

/** State of the webhook as the loaded deliveries (newest first) show it; `null` without any. */
export function webhookStatus(
  deliveries: readonly WebhookDelivery[],
  now: Date,
): WebhookStatus | null {
  const newest = deliveries[0];
  if (newest === undefined) return null;
  // A fact about our server, whoever sent the request.
  if (newest.error === "app_secret_not_set") {
    return { label: "Не работает", tone: "danger", text: "не задан WHATSAPP_APP_SECRET" };
  }
  // The address is public: unsigned requests of strangers say nothing about the webhook.
  const signed = deliveries.find((delivery) => delivery.signatureValid);
  if (signed === undefined) {
    // Only a signature that did not match points at a broken webhook.
    const mismatch = deliveries.some((delivery) => delivery.error === "invalid_signature");
    return {
      ...(mismatch
        ? { label: "Подпись не проходит", tone: "danger" }
        : { label: "Нет подтверждённых событий", tone: "neutral" }),
      text: "среди последних событий нет ни одного с верной подписью",
    };
  }
  const last = `последнее событие ${ago(signed.receivedAt, now)}`;
  if (signed.status === "failed") {
    return { label: "Ошибка", tone: "danger", text: `${last} не обработано` };
  }
  if (now.getTime() - Date.parse(signed.receivedAt) > DAY_MS) {
    return { label: "Давно нет событий", tone: "neutral", text: last };
  }
  return { label: "Работает", tone: "success", text: `${last} · подпись проверяется` };
}
