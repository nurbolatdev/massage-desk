import { plural } from "../format";

export const SERVICE_TITLE = "Услуга";
export const NEW_SERVICE_TITLE = "Новая услуга";
export const NAME_LABEL = "Название";
export const SAVE_SERVICE_LABEL = "Сохранить";
export const DURATION_TITLE = "Длительность, минут";
export const PRICE_TITLE = "Цена";
export const PRICE_SUFFIX = "₸";
export const OFFERED_LABEL = "Бот предлагает эту услугу";
export const SAVING_LABEL = "Сохраняем…";
export const SAVE_OFFLINE_TEXT = "Сохранить услугу можно, когда телефон подключится к интернету.";
export const LOAD_OFFLINE_TEXT = "Услуга появится, когда телефон подключится к интернету.";
export const LOAD_FAILED_TEXT = "Не получилось загрузить услугу. Попробуйте ещё раз.";
export const GONE_TITLE = "Услуга не найдена";
export const GONE_TEXT = "Вернитесь к списку услуг — он обновится.";
export const BACK_TO_LIST_LABEL = "К списку услуг";

export const DURATION_PRESETS = [30, 45, 60, 90, 120];
export const NEW_SERVICE_DURATION = 60;

/** Presets, plus the stored duration when it is not a preset, ascending. */
export function durationChoices(current: number | null): number[] {
  if (current === null || DURATION_PRESETS.includes(current)) return DURATION_PRESETS;
  return [...DURATION_PRESETS, current].sort((a, b) => a - b);
}

/** 5 chips per row, 3 from a 120 % font up. */
export function durationColumns(fontScale: number): number {
  return fontScale >= 1.2 ? 3 : 5;
}

export function durationA11y(min: number): string {
  return `${min} ${plural(min, "минута", "минуты", "минут")}`;
}
