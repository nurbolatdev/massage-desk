import { plural } from "@/lib/format";

export const WAITING_HINT = "Нажмите, чтобы ответить";

/** "2 клиента ждут вашего ответа" */
export function waitingTitle(n: number): string {
  return `${n} ${plural(n, "клиент ждёт", "клиента ждут", "клиентов ждут")} вашего ответа`;
}
