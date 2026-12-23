import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { ChatHeader } from "@/components/ChatHeader";
import { callPhone } from "@/lib/contact";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Feather: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text> };
});

jest.mock("@/lib/contact", () => ({ callPhone: jest.fn(() => Promise.resolve()) }));

const PHONE = "+77051184021";
const SUBTITLE = "+7 705 118 40 21 · запись вт, 9:00";

type Props = ComponentProps<typeof ChatHeader>;

function answers(humanMode: boolean, disabled = false) {
  return { humanMode, disabled, onChange: jest.fn<(value: boolean) => void>() };
}

async function show(overrides: Partial<Props> = {}) {
  const props: Props = {
    title: "Гульнара Тлеуова",
    subtitle: SUBTITLE,
    phone: PHONE,
    answers: answers(true),
    onBack: jest.fn(),
    ...overrides,
  };
  await render(<ChatHeader {...props} />);
  return props;
}

const tab = (name: string) => screen.getByRole("tab", { name });

describe("ChatHeader", () => {
  beforeEach(() => {
    jest.mocked(callPhone).mockClear();
  });

  it("shows the name as a heading and the line under it", async () => {
    await show();
    expect(screen.getByRole("header", { name: "Гульнара Тлеуова" })).toBeOnTheScreen();
    expect(screen.getByText(SUBTITLE)).toBeOnTheScreen();
  });

  it("goes back", async () => {
    const { onBack } = await show();
    await fireEvent.press(screen.getByRole("button", { name: "Назад" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("calls the client's phone", async () => {
    await show();
    await fireEvent.press(screen.getByRole("button", { name: "Позвонить" }));
    expect(callPhone).toHaveBeenCalledWith(PHONE);
  });

  it("shows that the master answers and hands the chat to the bot", async () => {
    const own = answers(true);
    await show({ answers: own });
    expect(screen.getByText("Отвечает:")).toBeOnTheScreen();
    expect(tab("Я").props.accessibilityState).toMatchObject({ selected: true });
    expect(tab("Бот").props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(tab("Бот"));
    expect(own.onChange).toHaveBeenCalledWith(false);
  });

  it("shows that the bot answers and hands the chat to the master", async () => {
    const bot = answers(false);
    await show({ answers: bot });
    expect(tab("Бот").props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(tab("Я"));
    expect(bot.onChange).toHaveBeenCalledWith(true);
  });

  it("switches nothing when disabled but still calls", async () => {
    const off = answers(true, true);
    await show({ answers: off });
    await fireEvent.press(tab("Бот"));
    expect(off.onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Позвонить" }));
    expect(callPhone).toHaveBeenCalledWith(PHONE);
  });

  it("leaves no empty line without a subtitle", async () => {
    await show({ subtitle: null, answers: null, phone: null });
    // the back icon and the name
    expect(screen.getAllByText(/.*/)).toHaveLength(2);
  });

  it("has no call button without a phone", async () => {
    await show({ phone: null });
    expect(screen.queryByRole("button", { name: "Позвонить" })).not.toBeOnTheScreen();
  });

  it("has no switch without the answers", async () => {
    await show({ answers: null });
    expect(screen.queryByText("Отвечает:")).not.toBeOnTheScreen();
    expect(screen.queryByRole("tab")).not.toBeOnTheScreen();
  });
});
