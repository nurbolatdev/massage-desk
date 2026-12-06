import { plural } from "@/lib/format";

import type { Service } from "./services";
import { serviceLine } from "./services";
import { LOAD_ERROR_TEXT, todayState } from "./todayState";
import type { TodayState, TodayStateInput } from "./todayState";

export const SERVICES_TITLE = "Услуги и цены";
export const ADD_SERVICE_LABEL = "Добавить услугу";
export const HIDDEN_SERVICE_TEXT = "Скрыта — бот не предлагает";
export const SERVICES_EMPTY_TEXT = "Услуг пока нет. Без них клиенты не смогут записаться.";
export const SERVICES_OFFLINE_EMPTY_TEXT = "Услуги появятся, когда телефон подключится к интернету.";
export const SERVICES_OFFLINE_TEXT = "Добавить или изменить услугу можно, когда телефон подключится к интернету.";
export const SERVICES_LOAD_ERROR_TEXT = "Не получилось загрузить услуги. Попробуйте ещё раз.";
export const SERVICES_REFRESH_FAILED_TITLE = "Не получилось обновить услуги";

export const NEW_SERVICE_TITLE = "Новая услуга";
export const SERVICE_TITLE = "Услуга";
export const NEW_SERVICE_SOON_TEXT = "Скоро здесь можно будет добавить услугу. Пока напишите Нурболату — он добавит.";
export const EDIT_SERVICE_SOON_TEXT =
  "Скоро здесь можно будет изменить название, длительность и цену. Пока напишите Нурболату — он поменяет.";

/** Spoken label of a list row: "Массаж спины, 60 мин · 8 000 ₸", hidden ones say the bot does not offer it. */
export function serviceRowLabel(service: Service): string {
  const base = `${service.name}, ${serviceLine(service)}`;
  return service.active ? base : `${base}, ${HIDDEN_SERVICE_TEXT.toLowerCase()}`;
}

/** Second line of the Settings row: how many services are on; undefined while there is no data. */
export function servicesSummary(services: Service[] | undefined): string | undefined {
  if (services === undefined) return undefined;
  if (services.length === 0) return "Услуг пока нет";
  const active = services.filter((s) => s.active).length;
  if (active === 0) return "Все услуги скрыты";
  return `${active} ${plural(active, "услуга включена", "услуги включены", "услуг включено")}`;
}

/** View state of the services list: the shared loading logic with service-specific load error text. */
export function servicesListState(input: TodayStateInput): TodayState {
  const state = todayState(input);
  return state.errorText === LOAD_ERROR_TEXT ? { ...state, errorText: SERVICES_LOAD_ERROR_TEXT } : state;
}
