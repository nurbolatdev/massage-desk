import { ApiError } from "@/lib/api/errors";

import { formatAmount, type Service, type UpdateServiceBody, type CreateServiceBody } from "./services";

/** Form fields as typed text. */
export type ServiceDraft = { name: string; duration: string; price: string };
/** Parsed, valid form values. */
export type ServiceValues = { name: string; durationMin: number; price: number };
/** Name of a form field. */
export type ServiceField = "name" | "duration" | "price";
/** Error text per wrong field. */
export type FieldProblems = Partial<Record<ServiceField, string>>;
/** What a successful save did. */
export type SaveOutcome = "saved" | "hidden" | "shown";
/** Kind of a failed save. */
export type ServiceSaveErrorKind = "offline" | "invalid" | "notFound" | "failed";

/** Fields in screen order. */
export const FIELD_ORDER: readonly ServiceField[] = ["name", "duration", "price"];

/** Longest name, same as the API. */
export const MAX_NAME_LENGTH = 100;
/** Shortest duration in minutes. */
export const MIN_DURATION_MIN = 5;
/** Longest duration in minutes. */
export const MAX_DURATION_MIN = 480;

/** Hint shown for a hidden service. */
export const HIDDEN_HINT = "Услуга скрыта: бот её не предлагает, записать на неё нельзя.";
/** Error text: empty name. */
export const NAME_EMPTY = "Введите название услуги.";
/** Error text: name too long. */
export const NAME_TOO_LONG = "Название — не длиннее 100 знаков.";
/** Error text: wrong duration. */
export const DURATION_INVALID = "Укажите длительность в минутах: от 5 до 480.";
/** Error text: wrong price. */
export const PRICE_INVALID = "Укажите цену в тенге, например 8000.";

const DURATION_PATTERN = /^\d{1,3}$/;
// same limits as the API: 10 digits, 2 after the comma
const PRICE_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

const SAVE_ERRORS: Record<Exclude<ServiceSaveErrorKind, "failed">, string> = {
  offline: "Нет связи с сервером. Услуга не сохранена — нажмите «Сохранить», когда интернет вернётся.",
  invalid: "Сервер не принял услугу. Проверьте название, длительность и цену.",
  notFound: "Эта услуга не найдена. Вернитесь к списку — он обновится.",
};

/** Form fields for a service; an empty draft when `service` is null. */
export function draftFrom(service: Service | null): ServiceDraft {
  if (!service) return { name: "", duration: "", price: "" };
  return {
    name: service.name,
    duration: String(service.durationMin),
    price: formatAmount(service.price),
  };
}

/** Validates a draft: parsed values, or a text per wrong field. */
export function checkDraft(draft: ServiceDraft): {
  values: ServiceValues | null;
  problems: FieldProblems;
} {
  const problems: FieldProblems = {};
  const name = draft.name.trim();
  if (name === "") problems.name = NAME_EMPTY;
  else if (name.length > MAX_NAME_LENGTH) problems.name = NAME_TOO_LONG;

  const durationText = draft.duration.trim();
  const durationMin = DURATION_PATTERN.test(durationText) ? Number(durationText) : NaN;
  if (!(durationMin >= MIN_DURATION_MIN && durationMin <= MAX_DURATION_MIN)) {
    problems.duration = DURATION_INVALID;
  }

  const priceText = draft.price.replace(/\s/g, "").replace(",", ".");
  const price = PRICE_PATTERN.test(priceText) ? Number(priceText) : NaN;
  if (Number.isNaN(price)) problems.price = PRICE_INVALID;

  if (Object.keys(problems).length > 0) return { values: null, problems };
  return { values: { name, durationMin, price }, problems };
}

/** Request body for a new service. */
export function createBody(values: ServiceValues): CreateServiceBody {
  return { name: values.name, durationMin: values.durationMin, price: values.price };
}

/** Request body with only the changed fields; `active` only when given and different. */
export function updateBody(
  service: Service,
  values: ServiceValues,
  active?: boolean,
): UpdateServiceBody {
  const body: UpdateServiceBody = {};
  if (values.name !== service.name) body.name = values.name;
  if (values.durationMin !== service.durationMin) body.durationMin = values.durationMin;
  if (values.price !== service.price) body.price = values.price;
  if (active !== undefined && active !== service.active) body.active = active;
  return body;
}

/** True when nothing changed, so no request is needed. */
export function isEmptyBody(body: UpdateServiceBody): boolean {
  return Object.keys(body).length === 0;
}

/** Confirmation text after a successful save, hide or restore. */
export function savedText(outcome: SaveOutcome, name: string): string {
  if (outcome === "hidden") return `Услуга «${name}» скрыта — бот её не предлагает.`;
  if (outcome === "shown") return `Услуга «${name}» снова доступна для записи.`;
  return `Сохранено: «${name}».`;
}

/** Sorts a failed save into the kind that picks the text. */
export function serviceSaveErrorKind(error: unknown): ServiceSaveErrorKind {
  if (!(error instanceof ApiError)) return "failed";
  if (error.kind === "network") return "offline";
  if (error.code === "INVALID_REQUEST") return "invalid";
  if (error.code === "SERVICE_NOT_FOUND") return "notFound";
  return "failed";
}

/** Text for a failed save. */
export function serviceSaveErrorText(kind: ServiceSaveErrorKind, error: unknown): string {
  if (kind !== "failed") return SAVE_ERRORS[kind];
  if (error instanceof ApiError && error.status !== undefined) {
    return `Сервер ответил с ошибкой. Код: ${error.status}. Услуга не сохранена.`;
  }
  return "Услуга не сохранена. Попробуйте ещё раз через минуту.";
}
