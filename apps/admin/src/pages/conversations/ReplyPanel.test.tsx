// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  REPLY_BOT_PLACEHOLDER,
  REPLY_MAX_LENGTH,
  REPLY_OFFLINE_TEXT,
  REPLY_PLACEHOLDER,
  REPLY_SENT_TEXT,
  SENDING_LABEL,
} from "@/lib/data/reply";

import { ReplyPanel } from "./ReplyPanel";

type Props = ComponentProps<typeof ReplyPanel>;

function renderPanel(props: Partial<Props> = {}) {
  const all: Props = {
    text: "Жду вас",
    onChangeText: vi.fn(),
    notices: [],
    closedNotice: null,
    online: true,
    botAnswers: false,
    sending: false,
    sent: false,
    disabled: false,
    onSend: vi.fn(),
    fieldRef: createRef<HTMLTextAreaElement>(),
    ...props,
  };
  const { rerender } = render(<ReplyPanel {...all} />);
  return { ...all, update: (next: Partial<Props>) => rerender(<ReplyPanel {...all} {...next} />) };
}

const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ответ" });
const button = () => screen.getByRole("button");
const description = () => {
  const id = button().getAttribute("aria-describedby");
  return id === null ? null : document.getElementById(id)?.textContent;
};

afterEach(cleanup);

describe("ReplyPanel", () => {
  it("has a labelled field, a placeholder and a button that sends", () => {
    const { onSend, onChangeText } = renderPanel();
    expect(field().placeholder).toBe(REPLY_PLACEHOLDER);
    expect(field().maxLength).toBe(REPLY_MAX_LENGTH);
    expect(button().textContent).toBe("Отправить");
    expect(button().getAttribute("aria-disabled")).toBe("false");
    expect(description()).toBeNull();

    fireEvent.change(field(), { target: { value: "Да" } });
    expect(onChangeText).toHaveBeenCalledWith("Да");
    fireEvent.click(button());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("does not send on Enter", () => {
    const { onSend } = renderPanel();
    fireEvent.keyDown(field(), { key: "Enter", code: "Enter" });
    fireEvent.keyUp(field(), { key: "Enter", code: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(field().form).toBeNull();
  });

  it.each<[string, Partial<Props>]>([
    ["offline", { online: false }],
    ["sending", { sending: true }],
    ["switching who answers", { disabled: true }],
    ["the bot answers", { botAnswers: true }],
    ["only spaces", { text: "  " }],
  ])("does not send while %s", (_, props) => {
    const { onSend } = renderPanel(props);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button());
    expect(onSend).not.toHaveBeenCalled();
  });

  it("keeps the focus in a read-only field while sending", () => {
    const { update } = renderPanel();
    field().focus();
    update({ sending: true });
    expect(field().readOnly).toBe(true);
    expect(document.activeElement).toBe(field());
    expect(button().textContent).toBe(SENDING_LABEL);
    expect(screen.getByRole("status").textContent).toBe(SENDING_LABEL);

    update({ sent: true });
    expect(screen.getByRole("status").textContent).toBe(REPLY_SENT_TEXT);
  });

  it("explains offline next to the button", () => {
    renderPanel({ online: false });
    expect(description()).toBe(REPLY_OFFLINE_TEXT);
  });

  it("says the bot answers in the empty field, or above a typed text", () => {
    const { update } = renderPanel({ botAnswers: true, text: "" });
    expect(field().readOnly).toBe(true);
    expect(field().placeholder).toBe(REPLY_BOT_PLACEHOLDER);
    expect(screen.queryByText(REPLY_BOT_PLACEHOLDER)).toBeNull();

    update({ text: "Жду вас" });
    expect(description()).toBe(REPLY_BOT_PLACEHOLDER);
  });

  it("replaces the field when the window is closed, but not while sending", () => {
    const { update } = renderPanel({ closedNotice: "Окно закрыто" });
    expect(screen.getByText("Окно закрыто")).not.toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();

    update({ sending: true });
    expect(field()).not.toBeNull();
    expect(screen.queryByText("Окно закрыто")).toBeNull();
  });

  it("announces every notice", () => {
    renderPanel({ notices: ["Первое", "Второе"] });
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Первое",
      "Второе",
    ]);
  });
});
