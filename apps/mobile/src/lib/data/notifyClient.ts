export const NOTIFY_LABEL = "Уведомить клиента";
export const NOTIFY_LOCKED_HINT =
  "Выбор уже отправлен. Чтобы изменить его, закройте это окно и проверьте расписание.";

/** What the client will get, without promising delivery outside the 24-hour window. */
export function notifyText(notify: boolean): string {
  return notify
    ? "Клиенту придёт сообщение, если он писал в WhatsApp за последние сутки."
    : "Клиенту сообщение не придёт.";
}

/** The same in fewer words: the «Записано» notice has little room. */
export function noticeNotifyText(notify: boolean): string {
  return notify ? "Сообщение придёт, если клиент писал за сутки." : notifyText(false);
}
