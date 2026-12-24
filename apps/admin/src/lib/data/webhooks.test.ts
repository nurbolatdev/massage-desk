import { describe, expect, it } from "vitest";

import { NBSP } from "@/lib/format";

import { nextWebhooksCursor, type WebhookDelivery, webhookRow, webhookStatus } from "./webhooks";

const delivery: WebhookDelivery = {
  id: "w1",
  kind: "message",
  detail: "text",
  signatureValid: true,
  status: "processed",
  error: null,
  receivedAt: "2026-11-03T09:12:03+05:00",
  durationMs: 412,
};

const stranger: WebhookDelivery = {
  ...delivery,
  id: "w0",
  kind: "unknown",
  detail: null,
  signatureValid: false,
  status: "rejected",
  error: "invalid_signature",
  durationMs: null,
};

const TODAY = "2026-11-03";

function row(patch: Partial<WebhookDelivery> = {}, today: string | undefined = TODAY) {
  return webhookRow({ ...delivery, ...patch }, today);
}

function page(length: number): WebhookDelivery[] {
  return Array.from({ length }, (_, i) => ({ ...delivery, id: `w${i}` }));
}

describe("nextWebhooksCursor", () => {
  it("asks for the next page only after a full one", () => {
    expect(nextWebhooksCursor(page(20))).toBe("w19");
    expect(nextWebhooksCursor(page(19))).toBeUndefined();
    expect(nextWebhooksCursor([])).toBeUndefined();
  });
});

describe("webhookRow", () => {
  it("keeps the id", () => {
    expect(row().id).toBe("w1");
  });

  it.each([
    ["2026-11-03T09:12:03+05:00", TODAY, "09:12:03"],
    ["2026-10-31T21:40:05+05:00", "2026-11-01", "вчера 21:40:05"],
    ["2026-11-02T09:12:03+05:00", "2026-11-04", "2 нояб. 09:12:03"],
    ["2026-11-03T09:12:03.123456+05:00", TODAY, "09:12:03"],
  ])("shows %s on %s as %s", (receivedAt, today, time) => {
    expect(row({ receivedAt }, today).time).toBe(time);
  });

  it("shows the date while today is unknown", () => {
    expect(webhookRow(delivery, undefined).time).toBe("3 нояб. 09:12:03");
  });

  it.each<[WebhookDelivery["kind"], string | null, boolean, string]>([
    ["message", "text", true, "message · text"],
    ["status", "delivered", true, "status · delivered"],
    ["message", null, true, "message"],
    ["status", null, true, "status"],
    ["other", null, true, "другое событие"],
    ["unknown", null, true, "не удалось прочитать"],
    ["unknown", null, false, "неизвестный источник"],
  ])("names the kind %s with detail %s (signed: %s)", (kind, detail, signatureValid, label) => {
    expect(row({ kind, detail, signatureValid }).kind).toBe(label);
  });

  it.each<[WebhookDelivery["status"], string, string]>([
    ["received", "Получено", "info"],
    ["processed", "Обработано", "success"],
    ["duplicate", "Повтор", "neutral"],
    ["rejected", "Отклонено", "neutral"],
    ["failed", "Ошибка", "danger"],
  ])("shows the status %s", (status, label, tone) => {
    expect(row({ status }).status).toEqual({ label, tone });
  });

  it("marks a verified signature", () => {
    expect(row().signature).toEqual({ label: "OK", tone: "success" });
  });

  it.each<[string, string, string, string | null]>([
    ["app_secret_not_set", "Не проверена", "neutral", "нет секрета"],
    ["missing_signature", "Нет", "danger", null],
    ["invalid_signature", "Неверная", "danger", null],
    ["body_too_large", "Не проверена", "neutral", "больше 3 МБ"],
  ])("explains the refusal %s", (error, label, tone, reason) => {
    const result = row({ signatureValid: false, status: "rejected", error });

    expect(result.signature).toEqual({ label, tone });
    expect(result.reason).toBe(reason);
  });

  it.each<[string | null, string | null]>([
    ["invalid_json", "не JSON"],
    ["nul_character", "недопустимый символ"],
    ["org.example.SomeException", "SomeException"],
    [null, null],
  ])("explains the failure %s", (error, reason) => {
    const result = row({ status: "failed", error });

    expect(result.signature.label).toBe("OK");
    expect(result.reason).toBe(reason);
  });

  it.each<[number | null, string]>([
    [1204, `1${NBSP}204`],
    [0, "0"],
    [null, "—"],
  ])("shows the duration %s", (durationMs, duration) => {
    expect(row({ durationMs }).duration).toBe(duration);
  });
});

describe("webhookStatus", () => {
  const after = (ms: number) => new Date(Date.parse(delivery.receivedAt) + ms);
  const minute = 60_000;
  const day = 24 * 60 * minute;
  const working = {
    label: "Работает",
    tone: "success",
    text: `последнее событие 2${NBSP}мин назад · подпись проверяется`,
  };

  it("says nothing without deliveries", () => {
    expect(webhookStatus([], after(0))).toBeNull();
  });

  it("reports a missing secret, even over a verified delivery", () => {
    const refused = { ...stranger, error: "app_secret_not_set" };

    expect(webhookStatus([refused, delivery], after(2 * minute))).toEqual({
      label: "Не работает",
      tone: "danger",
      text: "не задан WHATSAPP_APP_SECRET",
    });
  });

  it("reports that no signature passes", () => {
    expect(webhookStatus([stranger], after(0))).toEqual({
      label: "Подпись не проходит",
      tone: "danger",
      text: "среди последних событий нет ни одного с верной подписью",
    });
  });

  it("reports a mismatched signature under unsigned requests", () => {
    const unsigned = { ...stranger, error: "missing_signature" };

    expect(webhookStatus([unsigned, stranger], after(0))?.label).toBe("Подпись не проходит");
  });

  it.each(["missing_signature", "body_too_large", "app_secret_not_set"])(
    "stays neutral when nothing is verified and the older refusal is %s",
    (error) => {
      const unsigned = { ...stranger, error: "missing_signature" };

      expect(webhookStatus([unsigned, { ...stranger, error }], after(0))).toEqual({
        label: "Нет подтверждённых событий",
        tone: "neutral",
        text: "среди последних событий нет ни одного с верной подписью",
      });
    },
  );

  it("reports a failed delivery", () => {
    const failed: WebhookDelivery = { ...delivery, status: "failed", error: "invalid_json" };

    expect(webhookStatus([failed], after(2 * minute))).toEqual({
      label: "Ошибка",
      tone: "danger",
      text: `последнее событие 2${NBSP}мин назад не обработано`,
    });
    expect(webhookStatus([failed], after(2 * day))?.text).toBe(
      "последнее событие 3 нояб. не обработано",
    );
  });

  it("works while a stranger sends unsigned requests", () => {
    expect(webhookStatus([stranger, delivery], after(2 * minute))).toEqual(working);
  });

  it.each(["duplicate", "received"] as const)("works after a %s delivery", (status) => {
    expect(webhookStatus([{ ...delivery, status }], after(2 * minute))).toEqual(working);
  });

  it("still works after exactly 24 hours", () => {
    expect(webhookStatus([delivery], after(day))).toEqual({
      label: "Работает",
      tone: "success",
      text: `последнее событие 24${NBSP}ч назад · подпись проверяется`,
    });
  });

  it("reports silence after more than 24 hours", () => {
    expect(webhookStatus([delivery], after(day + minute))).toEqual({
      label: "Давно нет событий",
      tone: "neutral",
      text: "последнее событие 3 нояб.",
    });
  });

  it.each<[number, string]>([
    [30_000, "только что"],
    [59 * minute, `59${NBSP}мин назад`],
    [60 * minute, `1${NBSP}ч назад`],
    [-minute, "только что"],
  ])("tells the age of %s ms", (passed, age) => {
    expect(webhookStatus([delivery], after(passed))?.text).toBe(
      `последнее событие ${age} · подпись проверяется`,
    );
  });
});
