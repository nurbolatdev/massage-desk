import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { ChatMessages } from "@/components/ChatMessages";
import { messageRows } from "@/lib/data/conversationView";
import type { Message } from "@/lib/data/messages";

const NOW = new Date("2026-11-02T06:00:00Z");

// newest first
const MESSAGES: Message[] = [
  { id: "3", author: "master", at: "2026-09-17T04:14:00Z", text: "Третье" },
  { id: "2", author: "bot", at: "2026-09-17T04:13:00Z", text: "Второе" },
  { id: "1", author: "client", at: "2026-09-17T04:12:00Z", text: "Первое" },
];

const ROWS = messageRows(MESSAGES, NOW, "Asia/Almaty");
const STATUS = <Text>Плашка</Text>;
const OLDER = <Text>Ранние</Text>;

describe("ChatMessages", () => {
  it("draws the messages in the given order", async () => {
    await render(<ChatMessages rows={ROWS} status={null} older={null} />);
    const shown = screen.getAllByText(/^(Первое|Второе|Третье)$/);
    expect(shown.map((text) => text.props.children)).toEqual(["Третье", "Второе", "Первое"]);
  });

  it("shows the status and the older block with the messages", async () => {
    await render(<ChatMessages rows={ROWS} status={STATUS} older={OLDER} />);
    expect(screen.getByText("Первое")).toBeOnTheScreen();
    expect(screen.getByText("Плашка")).toBeOnTheScreen();
    expect(screen.getByText("Ранние")).toBeOnTheScreen();
    expect(screen.queryByText("Сообщений пока нет")).not.toBeOnTheScreen();
  });

  it("says that there are no messages yet and keeps the status", async () => {
    await render(<ChatMessages rows={[]} status={STATUS} older={OLDER} />);
    expect(screen.getByText("Сообщений пока нет")).toBeOnTheScreen();
    expect(screen.getByText("Плашка")).toBeOnTheScreen();
    expect(screen.queryByText("Ранние")).not.toBeOnTheScreen();
  });
});
