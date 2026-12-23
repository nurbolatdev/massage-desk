import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, userEvent } from "@testing-library/react-native";

import { ChatRow, WaitingChatCard } from "@/components/ChatRow";
import { chatRow } from "@/lib/data/chatsList";
import type { Conversation } from "@/lib/data/conversations";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Feather: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text> };
});

const NOW = new Date("2026-11-02T06:00:00Z");

function chat(overrides: Partial<Conversation> = {}) {
  const conversation: Conversation = {
    id: "1",
    clientId: "2",
    humanMode: false,
    windowClosesAt: null,
    clientName: "Айгуль Сапарова",
    clientPhone: "+77774102209",
    waiting: false,
    lastMessage: { at: "2026-11-02T03:30:00Z", author: "bot", preview: "Напоминаю о массаже" },
    ...overrides,
  };
  return chatRow(conversation, NOW, "Asia/Almaty");
}

const fromClient = () =>
  chat({ lastMessage: { at: "2026-11-02T03:30:00Z", author: "client", preview: "Можно на дом?" } });

describe("ChatRow", () => {
  it("shows the initials, name, time, author and message", async () => {
    await render(<ChatRow chat={chat()} divider={false} onPress={jest.fn()} />);
    for (const text of ["АС", "Айгуль Сапарова", "08:30", "Бот", "Напоминаю о массаже"]) {
      expect(screen.getByText(text)).toBeOnTheScreen();
    }
  });

  it("tags the master's own message", async () => {
    const own = chat({ lastMessage: { at: "2026-11-02T03:30:00Z", author: "master", preview: "Жду вас" } });
    await render(<ChatRow chat={own} divider onPress={jest.fn()} />);
    expect(screen.getByText("Вы")).toBeOnTheScreen();
    expect(screen.queryByText("Бот")).not.toBeOnTheScreen();
  });

  it("has no tag and no quotes for the client's message", async () => {
    await render(<ChatRow chat={fromClient()} divider={false} onPress={jest.fn()} />);
    expect(screen.getByText("Можно на дом?")).toBeOnTheScreen();
    expect(screen.queryByText("Бот")).not.toBeOnTheScreen();
    expect(screen.queryByText("Вы")).not.toBeOnTheScreen();
  });

  it("renders no empty time or message without a last message", async () => {
    await render(<ChatRow chat={chat({ lastMessage: undefined })} divider={false} onPress={jest.fn()} />);
    expect(screen.getAllByText(/.*/)).toHaveLength(2);
  });

  it("is one button with the row's label and a hint", async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<ChatRow chat={chat()} divider={false} onPress={onPress} />);
    const button = screen.getByRole("button", { name: "Айгуль Сапарова, 08:30, Бот: Напоминаю о массаже" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(button.props.accessibilityHint).toBe("Открыть чат");

    await user.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("WaitingChatCard", () => {
  it("quotes the client's message", async () => {
    await render(<WaitingChatCard chat={fromClient()} onPress={jest.fn()} />);
    expect(screen.getByText("«Можно на дом?»")).toBeOnTheScreen();
    expect(screen.getByText("08:30")).toBeOnTheScreen();
    expect(screen.getByLabelText("Айгуль Сапарова, 08:30, Можно на дом?")).toBeOnTheScreen();
  });

  it("is one button with the card's label and a hint", async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<WaitingChatCard chat={fromClient()} onPress={onPress} />);
    const button = screen.getByRole("button", { name: "Айгуль Сапарова, 08:30, Можно на дом?" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(button.props.accessibilityHint).toBe("Открыть чат");

    await user.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("shows the phone and +7 for a client without a name", async () => {
    await render(<WaitingChatCard chat={chat({ clientName: null })} onPress={jest.fn()} />);
    expect(screen.getByText("+7")).toBeOnTheScreen();
    expect(screen.getByText("+7 777 410 22 09", { normalizer: (text) => text })).toBeOnTheScreen();
  });

  it("shows an icon when there are no letters for the avatar", async () => {
    await render(<WaitingChatCard chat={chat({ clientName: null, clientPhone: "+998901234567" })} onPress={jest.fn()} />);
    expect(screen.getByText("icon:user")).toBeOnTheScreen();
  });

  it("renders no empty time or message without a last message", async () => {
    await render(<WaitingChatCard chat={chat({ lastMessage: undefined })} onPress={jest.fn()} />);
    expect(screen.getAllByText(/.*/)).toHaveLength(2);
  });
});
