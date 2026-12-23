import { describe, expect, it } from "@jest/globals";
import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { MessageBubble } from "@/components/MessageBubble";
import { messageRows } from "@/lib/data/conversationView";
import type { Message } from "@/lib/data/messages";
import { colors, radii } from "@/theme";

const NOW = new Date("2026-11-02T06:00:00Z");

function message(overrides: Partial<Message> = {}): Message {
  return {
    id: "1",
    author: "client",
    at: "2026-09-17T04:12:00Z",
    text: "Спасибо, было отлично!",
    ...overrides,
  };
}

/** The row of the first message; the messages are newest first. */
function row(...messages: Message[]) {
  const [first] = messageRows(messages, NOW, "Asia/Almaty");
  if (first === undefined) throw new Error("no message");
  return first;
}

const styleOf = (element: { props: { style?: unknown } } | null) =>
  StyleSheet.flatten(element?.props.style as never) as Record<string, unknown>;

describe("MessageBubble", () => {
  it.each([
    ["client", "Клиент", "flex-start", colors.surface, colors.ink, "borderTopLeftRadius", "borderTopRightRadius"],
    ["bot", "Бот", "flex-end", colors.primarySoft, colors.ink, "borderTopRightRadius", "borderTopLeftRadius"],
    ["master", "Вы", "flex-end", colors.primary, colors.onPrimary, "borderTopRightRadius", "borderTopLeftRadius"],
  ] as const)("draws the %s message", async (author, label, side, background, color, cut, whole) => {
    const shown = row(message({ author }));
    await render(<MessageBubble message={shown} />);
    const text = screen.getByText("Спасибо, было отлично!");
    const bubble = styleOf(text.parent);
    expect(screen.getByText(label)).toBeOnTheScreen();
    expect(styleOf(screen.getByLabelText(shown.label)).alignItems).toBe(side);
    expect(bubble.backgroundColor).toBe(background);
    expect(bubble.borderRadius).toBe(radii[18]);
    expect(bubble[cut]).toBe(radii[4]);
    expect(bubble[whole]).toBeUndefined();
    expect(styleOf(text).color).toBe(color);
    expect(styleOf(text).fontStyle).toBeUndefined();
  });

  it("shows the day mark outside the spoken message", async () => {
    await render(<MessageBubble message={row(message())} />);
    expect(screen.getByText("17 сентября")).toBeOnTheScreen();
    const spoken = screen.getAllByLabelText("Клиент, 09:12: Спасибо, было отлично!");
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.props.accessible).toBe(true);
    expect(within(screen.getByLabelText(/^Клиент/)).queryByText("17 сентября")).not.toBeOnTheScreen();
  });

  it("has no day mark after an older message of the same day", async () => {
    const older = message({ id: "0", at: "2026-09-17T04:00:00Z", text: "Добрый день" });
    await render(<MessageBubble message={row(message(), older)} />);
    expect(screen.queryByText("17 сентября")).not.toBeOnTheScreen();
  });

  it("says in italics that a message has no text", async () => {
    await render(<MessageBubble message={row(message({ author: "master", text: null }))} />);
    const style = styleOf(screen.getByText("Сообщение без текста"));
    expect(style.fontStyle).toBe("italic");
    expect(style.color).toBe(colors.onPrimary);
  });

  it("does not cut a long message", async () => {
    const long = "Первая строка\nВторая строка\nТретья строка";
    await render(<MessageBubble message={row(message({ text: long }))} />);
    const text = screen.getByText(long, { normalizer: (value) => value });
    expect(text.props.numberOfLines).toBeUndefined();
  });
});
