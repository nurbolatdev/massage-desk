import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";

import { ReplyPanel, replyFieldMaxHeight } from "@/components/ReplyPanel";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Feather: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text> };
});

const QUICK = ["Здравствуйте! Отвечу лично.", "Перезвоню через 10 минут", "Да, приходите"];
const OFFLINE = "Ответить можно, когда телефон подключится к интернету.";
const BOT_HINT = "Нажмите «Я», чтобы ответить";

async function show(props: Partial<ComponentProps<typeof ReplyPanel>> = {}) {
  const handlers = { onChangeText: jest.fn(), onSend: jest.fn(), onQuickReply: jest.fn() };
  await render(
    <ReplyPanel
      text="Добрый день"
      notice={null}
      online
      botAnswers={false}
      sending={false}
      disabled={false}
      keyboardOpen={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

const field = () => screen.getByLabelText("Сообщение");
const button = (name: string) => screen.getByRole("button", { name });
// The banner is not one accessibility element, so a role query does not reach it.
const alerts = () => screen.container.queryAll((node) => node.props.accessibilityRole === "alert");

function expectQuickReplies(enabled: boolean) {
  for (const reply of QUICK) {
    if (enabled) expect(button(reply)).toBeEnabled();
    else expect(button(reply)).toBeDisabled();
  }
}

describe("ReplyPanel", () => {
  it("shows the quick replies and the field and reports typing and presses", async () => {
    const handlers = await show();

    expectQuickReplies(true);
    expect(field().props.placeholder).toBe("Ваше сообщение");
    expect(field().props.editable).toBe(true);

    await fireEvent.changeText(field(), "Добрый вечер");
    expect(handlers.onChangeText).toHaveBeenCalledWith("Добрый вечер");

    const user = userEvent.setup();
    await user.press(button("Отправить"));
    expect(handlers.onSend).toHaveBeenCalledTimes(1);
    await user.press(button("Перезвоню через 10 минут"));
    expect(handlers.onQuickReply).toHaveBeenCalledTimes(1);
    expect(handlers.onQuickReply).toHaveBeenCalledWith("Перезвоню через 10 минут");
    expect(alerts()).toHaveLength(0);
    expect(screen.queryByText(OFFLINE)).not.toBeOnTheScreen();
    expect(screen.queryByText(BOT_HINT)).not.toBeOnTheScreen();
  });

  it.each(["", "   "])("does not send the text %p but keeps the quick replies", async (text) => {
    await show({ text });

    expect(button("Отправить")).toBeDisabled();
    expectQuickReplies(true);
  });

  it("locks the field while the bot answers", async () => {
    await show({ text: "", botAnswers: true });

    expect(field().props.editable).toBe(false);
    expect(field().props.placeholder).toBe(BOT_HINT);
    expect(button("Отправить")).toBeDisabled();
    expectQuickReplies(true);
    expect(screen.queryByText(BOT_HINT)).not.toBeOnTheScreen();
  });

  it("repeats the reason above text left in the field while the bot answers", async () => {
    await show({ botAnswers: true });

    expect(screen.getByText(BOT_HINT)).toBeOnTheScreen();
    expect(field().props.value).toBe("Добрый день");
  });

  it("shows the sending state", async () => {
    await show({ sending: true });

    expect(button("Отправляется")).toBeDisabled();
    expect(button("Отправляется")).toBeBusy();
    expect(screen.queryByRole("button", { name: "Отправить" })).not.toBeOnTheScreen();
    expect(field().props.editable).toBe(false);
    expectQuickReplies(false);
  });

  it("disables the buttons offline but keeps the field editable", async () => {
    await show({ online: false });

    expect(screen.getByText(OFFLINE)).toBeOnTheScreen();
    expect(button("Отправить")).toBeDisabled();
    expectQuickReplies(false);
    expect(field().props.editable).toBe(true);
  });

  it("disables the buttons while who answers is being switched", async () => {
    await show({ disabled: true });

    expect(button("Отправить")).toBeDisabled();
    expectQuickReplies(false);
  });

  it("shows the notice as an alert", async () => {
    await show({ notice: "Сообщение не отправлено." });

    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toHaveTextContent("Сообщение не отправлено.");
  });

  it("hides the quick replies above the keyboard but keeps the notice", async () => {
    await show({ keyboardOpen: true, notice: "Сообщение не отправлено." });

    for (const reply of QUICK) expect(screen.queryByRole("button", { name: reply })).not.toBeOnTheScreen();
    expect(alerts()).toHaveLength(1);
    expect(field()).toBeOnTheScreen();
    expect(button("Отправить")).toBeEnabled();
  });

  it("does not fix the height of anything with text", async () => {
    await show();

    for (const element of [field(), button("Да, приходите")]) {
      expect(StyleSheet.flatten(element.props.style)).not.toHaveProperty("height");
      expect(element.props.allowFontScaling).toBeUndefined();
      expect(element.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });
});

describe("replyFieldMaxHeight", () => {
  it("fits four lines with paddings and border on a tall screen", () => {
    expect(replyFieldMaxHeight(1, 844)).toBe(4 * 26 + 2 * 12 + 2 * 2);
  });

  it("takes a fifth of a low screen at a large font", () => {
    expect(replyFieldMaxHeight(1.3, 640)).toBe(128);
  });
});
