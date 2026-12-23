import { describe, expect, it, jest } from "@jest/globals";

import {
  subscribeTableChanges,
  type ChangeChannel,
  type ChangeClient,
  type ChangeFilter,
  type ChangeTable,
} from "./tableChanges";

function fakeClient() {
  const names: string[] = [];
  const filters: ChangeFilter[] = [];
  const handlers: (() => void)[] = [];
  let fireStatus: (status: string) => void = () => undefined;
  const channel: ChangeChannel = {
    on: (filter, onEvent) => {
      filters.push(filter);
      handlers.push(onEvent);
    },
    subscribe: (onStatus) => {
      fireStatus = onStatus;
    },
  };
  const removed: ChangeChannel[] = [];
  const client: ChangeClient = {
    channel: (name) => {
      names.push(name);
      return channel;
    },
    removeChannel: (c) => {
      removed.push(c);
    },
  };
  return {
    client,
    channel,
    names,
    filters,
    removed,
    event: (index = 0) => handlers[index]?.(),
    status: (s: string) => fireStatus(s),
  };
}

const ONE: readonly ChangeTable[] = ["appointments"];

describe("subscribeTableChanges", () => {
  it("listens to every change of the appointments table", () => {
    const fake = fakeClient();
    subscribeTableChanges(fake.client, "test-changes", ONE, jest.fn());
    expect(fake.names).toEqual(["test-changes"]);
    expect(fake.filters).toEqual([{ event: "*", schema: "public", table: "appointments" }]);
  });

  it("calls onChange once per change", () => {
    const fake = fakeClient();
    const onChange = jest.fn();
    subscribeTableChanges(fake.client, "test-changes", ONE, onChange);
    fake.event();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("calls onChange on every SUBSCRIBED but not on errors", () => {
    const fake = fakeClient();
    const onChange = jest.fn();
    subscribeTableChanges(fake.client, "test-changes", ONE, onChange);
    fake.status("SUBSCRIBED");
    expect(onChange).toHaveBeenCalledTimes(1);
    fake.status("CHANNEL_ERROR");
    expect(onChange).toHaveBeenCalledTimes(1);
    fake.status("SUBSCRIBED");
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("removes the channel and ignores later events", () => {
    const fake = fakeClient();
    const onChange = jest.fn();
    const unsubscribe = subscribeTableChanges(fake.client, "test-changes", ONE, onChange);
    unsubscribe();
    expect(fake.removed).toEqual([fake.channel]);
    fake.event();
    fake.status("SUBSCRIBED");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("listens to two tables on one channel", () => {
    const fake = fakeClient();
    const onChange = jest.fn();
    const unsubscribe = subscribeTableChanges(
      fake.client,
      "test-changes",
      ["conversations", "messages"],
      onChange,
    );
    expect(fake.names).toEqual(["test-changes"]);
    expect(fake.filters).toEqual([
      { event: "*", schema: "public", table: "conversations" },
      { event: "*", schema: "public", table: "messages" },
    ]);

    fake.event(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    fake.event(1);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(fake.removed).toEqual([fake.channel]);
    fake.event(0);
    fake.event(1);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
