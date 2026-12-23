import { plural } from "@/lib/format";

export const WAITING_HINT = "Нажмите, чтобы ответить";

/** "2 клиента ждут вашего ответа" */
export function waitingTitle(n: number): string {
  return `${n} ${plural(n, "клиент ждёт", "клиента ждут", "клиентов ждут")} вашего ответа`;
}

/** "Чаты, 2 ждут ответа", read out by the screen reader on the tab. */
export function chatsTabLabel(n: number): string {
  return `Чаты, ${n} ${plural(n, "ждёт", "ждут", "ждут")} ответа`;
}
