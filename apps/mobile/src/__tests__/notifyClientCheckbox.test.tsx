import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, userEvent } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { NotifyClientCheckbox } from "@/components/NotifyClientCheckbox";
import { NOTIFY_LABEL, NOTIFY_LOCKED_HINT, notifyText } from "@/lib/data/notifyClient";

type Options = { disabled?: boolean; locked?: boolean };

async function renderCheckbox(value: boolean, onValueChange: (value: boolean) => void, options: Options = {}) {
  await render(<NotifyClientCheckbox value={value} onValueChange={onValueChange} {...options} />);
  return screen.getByRole("checkbox", { name: NOTIFY_LABEL });
}

describe("NotifyClientCheckbox", () => {
  it.each([true, false])("reports checked=%s with its hint", async (value) => {
    const box = await renderCheckbox(value, jest.fn());
    expect(box.props.accessibilityState).toMatchObject({ checked: value, disabled: false });
    expect(box.props.accessibilityHint).toBe(notifyText(value));
    expect(screen.getByText(notifyText(value))).toBeTruthy();
  });

  it.each([true, false])("passes the opposite of %s on press", async (value) => {
    const onValueChange = jest.fn();
    await userEvent.press(await renderCheckbox(value, onValueChange));
    expect(onValueChange).toHaveBeenCalledWith(!value);
  });

  it.each([{ disabled: true }, { locked: true }])("ignores presses with %o", async (options) => {
    const onValueChange = jest.fn();
    const box = await renderCheckbox(true, onValueChange, options);
    await userEvent.press(box);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(box.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it.each([{ disabled: true }, { locked: true }])("dims only the box, not the texts, with %o", async (options) => {
    const card = await renderCheckbox(true, jest.fn(), options);
    const box = card.children[0];
    if (box === undefined || typeof box === "string") throw new Error("no box");
    expect(StyleSheet.flatten(card.props?.style as ViewStyle)?.opacity).toBeUndefined();
    expect(StyleSheet.flatten(box.props?.style as ViewStyle)?.opacity).toBe(0.6);
  });

  it("shows why the choice is locked", async () => {
    const box = await renderCheckbox(true, jest.fn(), { locked: true });
    expect(box.props.accessibilityHint).toBe(NOTIFY_LOCKED_HINT);
    expect(screen.getByText(NOTIFY_LOCKED_HINT)).toBeTruthy();
    expect(screen.queryByText(notifyText(true))).toBeNull();
  });
});
