import { describe, expect, it } from "@jest/globals";

import { NOTIFY_LABEL, NOTIFY_LOCKED_HINT, noticeNotifyText, notifyText } from "./notifyClient";

describe("notify client texts", () => {
  it("names the checkbox", () => {
    expect(NOTIFY_LABEL).toBe("Уведомить клиента");
  });

  it("warns that a message goes only to a recent writer", () => {
    expect(notifyText(true)).toBe("Клиенту придёт сообщение, если он писал в WhatsApp за последние сутки.");
  });

  it("says that nothing will be sent", () => {
    expect(notifyText(false)).toBe("Клиенту сообщение не придёт.");
  });

  it("is shorter in the notice", () => {
    expect(noticeNotifyText(true)).toBe("Сообщение придёт, если клиент писал за сутки.");
    expect(noticeNotifyText(false)).toBe("Клиенту сообщение не придёт.");
  });

  it("explains why the choice is locked", () => {
    expect(NOTIFY_LOCKED_HINT).toBe(
      "Выбор уже отправлен. Чтобы изменить его, закройте это окно и проверьте расписание.",
    );
  });
});
