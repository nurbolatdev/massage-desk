import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AnswersNotice, WindowClosedNotice } from "@/components/ChatNotices";
import { BOT_DISABLED_TEXT, BOT_SILENT_TEXT, windowNotice } from "@/lib/data/conversationView";
import type { Conversation } from "@/lib/data/conversations";
import { colors } from "@/theme";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Feather: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text> };
});

const NOW = new Date("2026-11-02T06:00:00Z");

function notice(windowClosesAt: string | null) {
  const conversation: Conversation = {
    id: "1",
    clientId: "2",
    humanMode: false,
    windowClosesAt,
    clientName: "Айгерим Нурланова",
    clientPhone: "+77762124503",
    waiting: false,
    lastMessage: undefined,
  };
  const shown = windowNotice(conversation, NOW);
  if (shown === null) throw new Error("the window is open");
  return shown;
}

const styleOf = (element: { props: { style?: unknown } } | null) =>
  StyleSheet.flatten(element?.props.style as never) as Record<string, unknown>;

describe("AnswersNotice", () => {
  it.each([BOT_SILENT_TEXT, BOT_DISABLED_TEXT])("announces «%s»", async (shown) => {
    await render(<AnswersNotice text={shown} />);
    const text = screen.getByText(shown);
    expect(styleOf(text).color).toBe(colors.accentStrong);
    expect(styleOf(text.parent).backgroundColor).toBe(colors.accentSoft);
    expect(text.parent?.props.accessibilityLiveRegion).toBe("polite");
    expect(screen.getByText("icon:alert-circle")).toBeOnTheScreen();
    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
  });
});

describe("WindowClosedNotice", () => {
  it("explains the closed window with only the template in bold", async () => {
    await render(<WindowClosedNotice notice={notice("2026-09-18T04:00:00Z")} />);
    const text = screen.getByText(
      "Клиент писал больше суток назад. WhatsApp разрешает отправить только готовый шаблон. Когда клиент ответит, можно писать как обычно.",
    );
    expect(styleOf(text).fontWeight).toBe("500");
    expect(styleOf(text).color).toBe(colors.infoStrong);
    expect(styleOf(text.parent).backgroundColor).toBe(colors.infoSoft);
    expect(styleOf(screen.getByText("готовый шаблон")).fontWeight).toBe("700");
    expect(screen.getByText("icon:lock")).toBeOnTheScreen();
    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
  });

  it("says that the client has never written", async () => {
    await render(<WindowClosedNotice notice={notice(null)} />);
    expect(screen.getByText(/^Клиент ещё не писал вам\. WhatsApp/)).toBeOnTheScreen();
    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
  });
});
