// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { StateCard } from "@/components/StateCard";

afterEach(cleanup);

describe("StateCard", () => {
  it("renders the title, text and action", () => {
    render(
      <StateCard
        icon={Inbox}
        title="Записей нет"
        text="Новые записи появятся здесь."
        action={<button type="button">Повторить</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Записей нет" })).toBeTruthy();
    expect(screen.getByText("Новые записи появятся здесь.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeTruthy();
  });

  const frame = ["rounded-16", "border", "border-line", "bg-surface"];

  it.each([
    ["StateCard", (bare?: boolean) => <StateCard icon={Inbox} title="т" text="т" bare={bare} />],
    ["PageSkeleton", (bare?: boolean) => <PageSkeleton bare={bare} />],
  ])("%s keeps its card frame unless it is bare", (_name, element) => {
    // The padded block is the one that carries the frame.
    const framed = render(element()).container.querySelector(".p-24");
    for (const name of frame) expect(framed?.classList.contains(name)).toBe(true);
    cleanup();

    const bare = render(element(true)).container.querySelector(".p-24");
    expect(bare).not.toBeNull();
    for (const name of frame) expect(bare?.classList.contains(name)).toBe(false);
  });
});
