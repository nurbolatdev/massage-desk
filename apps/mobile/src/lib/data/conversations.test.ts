import { describe, expect, it } from "@jest/globals";

import type { Conversation } from "./conversations";
import { nextConversationsOffset, toConversations } from "./conversations";

function chat(id: string): Conversation {
  return {
    id,
    clientId: `client-${id}`,
    clientName: null,
    clientPhone: "+77774102209",
    humanMode: false,
    waiting: false,
    windowClosesAt: null,
  };
}

function page(size: number): Conversation[] {
  return Array.from({ length: size }, (_, i) => chat(String(i)));
}

describe("nextConversationsOffset", () => {
  it("is the number of loaded rows after a full page", () => {
    const full = page(50);
    expect(nextConversationsOffset(full, [full])).toBe(50);
    expect(nextConversationsOffset(full, [full, full])).toBe(100);
  });

  it("is undefined after a short or empty page", () => {
    const full = page(50);
    const short = page(10);
    expect(nextConversationsOffset(short, [full, short])).toBeUndefined();
    expect(nextConversationsOffset([], [[]])).toBeUndefined();
  });
});

describe("toConversations", () => {
  it("keeps one row per id in the order of first appearance", () => {
    const rows = toConversations({
      pages: [
        [chat("a"), chat("b")],
        [chat("b"), chat("c")],
      ],
      pageParams: [0, 2],
    });
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "c"]);
  });
});
