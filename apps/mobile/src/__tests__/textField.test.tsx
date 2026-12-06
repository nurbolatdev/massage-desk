import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";

import { TextField } from "@/components/TextField";
import { colors } from "@/theme";

describe("TextField", () => {
  it("finds a plain field by its label", async () => {
    await render(
      <TextField label="Название" value="" onChangeText={jest.fn()} />,
    );
    expect(screen.getByLabelText("Название")).toBeOnTheScreen();
  });

  it("shows the suffix and adds it to the input label", async () => {
    await render(
      <TextField
        label="Цена"
        value="8000"
        onChangeText={jest.fn()}
        suffix="₸"
      />,
    );
    expect(screen.getByText("₸")).toBeOnTheScreen();
    expect(screen.getByLabelText("Цена, ₸")).toBeOnTheScreen();
  });

  it("shows the error text only when given", async () => {
    await render(
      <TextField
        label="Цена"
        value=""
        onChangeText={jest.fn()}
        error="Укажите цену."
      />,
    );
    expect(screen.getByText("Укажите цену.")).toBeOnTheScreen();
  });

  it("shows no error text without the prop", async () => {
    await render(<TextField label="Цена" value="" onChangeText={jest.fn()} />);
    expect(screen.queryByText("Укажите цену.")).not.toBeOnTheScreen();
  });

  it("draws no red border for an empty error text", async () => {
    await render(<TextField label="Цена" value="" onChangeText={jest.fn()} error="" />);
    expect(screen.getByLabelText("Цена").parent).not.toHaveStyle({ borderColor: colors.danger });
  });

  it("draws a red border for an error text", async () => {
    await render(<TextField label="Цена" value="" onChangeText={jest.fn()} error="Укажите цену." />);
    expect(screen.getByLabelText("Цена").parent).toHaveStyle({ borderColor: colors.danger });
  });
});
