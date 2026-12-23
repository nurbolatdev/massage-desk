// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnswerSwitch } from "./AnswerSwitch";

const bot = () => screen.getByRole("button", { name: "Бот" });
const master = () => screen.getByRole("button", { name: "Мастер" });

function renderSwitch(humanMode: boolean, disabled = false) {
  const onChange = vi.fn<(next: boolean) => void>();
  render(<AnswerSwitch humanMode={humanMode} disabled={disabled} onChange={onChange} />);
  return onChange;
}

afterEach(cleanup);

describe("AnswerSwitch", () => {
  it.each([
    [false, "Бот", "Мастер", "bg-primary"],
    [true, "Мастер", "Бот", "bg-ink"],
  ])("marks who answers when humanMode is %s", (humanMode, on, off, color) => {
    renderSwitch(humanMode);
    expect(screen.getByRole("group", { name: "Кто отвечает" }).textContent).toContain("Отвечает");
    const selected = screen.getByRole("button", { name: on });
    const other = screen.getByRole("button", { name: off });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    expect(selected.classList).toContain(color);
    expect(selected.classList).toContain("text-surface");
    expect(other.getAttribute("aria-pressed")).toBe("false");
    expect(other.classList).toContain("text-ink");
  });

  it("asks for the other mode only", () => {
    const fromBot = renderSwitch(false);
    fireEvent.click(bot());
    expect(fromBot).not.toHaveBeenCalled();
    fireEvent.click(master());
    expect(fromBot.mock.calls).toEqual([[true]]);

    cleanup();
    const fromMaster = renderSwitch(true);
    fireEvent.click(master());
    expect(fromMaster).not.toHaveBeenCalled();
    fireEvent.click(bot());
    expect(fromMaster.mock.calls).toEqual([[false]]);
  });

  it("ignores presses while disabled and stays focusable", () => {
    const onChange = renderSwitch(false, true);
    for (const button of [bot(), master()]) {
      expect(button.getAttribute("aria-disabled")).toBe("true");
      button.focus();
      expect(document.activeElement).toBe(button);
      fireEvent.click(button);
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(master().classList).toContain("text-neutral-fg");
    expect(bot().classList).toContain("bg-primary");
  });
});
