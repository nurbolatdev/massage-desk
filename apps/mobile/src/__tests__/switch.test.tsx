import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, userEvent } from "@testing-library/react-native";

import { Switch } from "@/components/Switch";

async function renderSwitch(
  value: boolean,
  onValueChange: (value: boolean) => void,
  disabled = false,
) {
  await render(
    <Switch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel="Бот предлагает"
      disabled={disabled}
    />,
  );
}

describe("Switch", () => {
  it("has the switch role and reports the checked state", async () => {
    await renderSwitch(true, jest.fn());
    expect(
      screen.getByRole("switch", { name: "Бот предлагает" }).props
        .accessibilityState,
    ).toMatchObject({
      checked: true,
    });
  });

  it("reports unchecked when off", async () => {
    await renderSwitch(false, jest.fn());
    expect(screen.getByRole("switch").props.accessibilityState).toMatchObject({
      checked: false,
    });
  });

  it("calls onValueChange with the opposite value on press", async () => {
    const onValueChange = jest.fn();
    await renderSwitch(true, onValueChange);
    await userEvent.press(screen.getByRole("switch"));
    expect(onValueChange).toHaveBeenCalledWith(false);
  });

  it("ignores presses when disabled", async () => {
    const onValueChange = jest.fn();
    await renderSwitch(false, onValueChange, true);
    await userEvent.press(screen.getByRole("switch"));
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
