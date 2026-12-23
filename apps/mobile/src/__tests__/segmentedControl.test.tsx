import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { SegmentedControl } from "@/components/SegmentedControl";
import { colors, typography } from "@/theme";

const OPTIONS = [
  { value: "week", label: "Неделя" },
  { value: "month", label: "Месяц" },
] as const;

const TONED_OPTIONS = [
  { value: "bot", label: "Бот", tone: "primary" },
  { value: "master", label: "Я", tone: "ink" },
] as const;

function tabStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole("tab", { name }).props.style);
}

function labelStyle(text: string) {
  return StyleSheet.flatten(screen.getByText(text).props.style);
}

async function renderControl(onChange: (value: "week" | "month") => void) {
  await render(<SegmentedControl options={OPTIONS} value="week" onChange={onChange} accessibilityLabel="Вид" />);
}

describe("SegmentedControl", () => {
  it("renders both labels inside a labelled tablist", async () => {
    await renderControl(jest.fn());
    expect(screen.getByText("Неделя")).toBeOnTheScreen();
    expect(screen.getByText("Месяц")).toBeOnTheScreen();
    expect(screen.getByLabelText("Вид").props.accessibilityRole).toBe("tablist");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("marks only the current value as selected", async () => {
    await renderControl(jest.fn());
    expect(screen.getByRole("tab", { name: "Неделя" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole("tab", { name: "Месяц" }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it("calls onChange when the other segment is pressed", async () => {
    const onChange = jest.fn<(value: "week" | "month") => void>();
    const user = userEvent.setup();
    await renderControl(onChange);
    await user.press(screen.getByRole("tab", { name: "Месяц" }));
    expect(onChange).toHaveBeenCalledWith("month");
  });

  it("does not call onChange when the selected segment is pressed", async () => {
    const onChange = jest.fn<(value: "week" | "month") => void>();
    const user = userEvent.setup();
    await renderControl(onChange);
    await user.press(screen.getByRole("tab", { name: "Неделя" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shares the width equally between 48 dp segments when filled", async () => {
    const onChange = jest.fn<(value: "week" | "month") => void>();
    const user = userEvent.setup();
    await render(<SegmentedControl options={OPTIONS} value="week" onChange={onChange} accessibilityLabel="Вид" fill />);

    for (const tab of screen.getAllByRole("tab")) {
      expect(StyleSheet.flatten(tab.props.style)).toMatchObject({ flex: 1, minHeight: 48 });
    }
    expect(screen.getByRole("tab", { name: "Неделя" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole("tab", { name: "Месяц" }).props.accessibilityState).toMatchObject({ selected: false });

    await user.press(screen.getByRole("tab", { name: "Неделя" }));
    expect(onChange).not.toHaveBeenCalled();
    await user.press(screen.getByRole("tab", { name: "Месяц" }));
    expect(onChange).toHaveBeenCalledWith("month");
  });

  it.each([
    ["bot", "Бот", "Я", colors.primary],
    ["master", "Я", "Бот", colors.ink],
  ] as const)("fills the selected %s segment with its tone", async (value, selected, other, background) => {
    await render(
      <SegmentedControl options={TONED_OPTIONS} value={value} onChange={jest.fn()} accessibilityLabel="Кто отвечает" fill />,
    );

    expect(tabStyle(selected).backgroundColor).toBe(background);
    expect(labelStyle(selected)).toMatchObject({ color: colors.onPrimary, fontSize: typography.body.fontSize, fontWeight: "700" });
    expect(tabStyle(other).backgroundColor).toBeUndefined();
    expect(labelStyle(other)).toMatchObject({ color: colors.ink, fontSize: typography.body.fontSize, fontWeight: "700" });
  });

  it("keeps the surface fill for a selected segment without a tone", async () => {
    await renderControl(jest.fn());
    expect(tabStyle("Неделя").backgroundColor).toBe(colors.surface);
  });

  it("cannot be switched when disabled but still shows the current value", async () => {
    const onChange = jest.fn<(value: "bot" | "master") => void>();
    const user = userEvent.setup();
    await render(
      <SegmentedControl options={TONED_OPTIONS} value="master" onChange={onChange} accessibilityLabel="Кто отвечает" disabled />,
    );

    await user.press(screen.getByRole("tab", { name: "Бот" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: "Я" }).props.accessibilityState).toMatchObject({ selected: true, disabled: true });
    expect(screen.getByRole("tab", { name: "Бот" }).props.accessibilityState).toMatchObject({ selected: false, disabled: true });
    expect(tabStyle("Я").backgroundColor).toBe(colors.ink);
    expect(labelStyle("Я").color).toBe(colors.onPrimary);
    expect(labelStyle("Бот").color).toBe(colors.neutralFg);
  });
});
