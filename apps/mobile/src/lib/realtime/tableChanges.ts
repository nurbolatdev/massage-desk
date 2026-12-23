export type ChangeTable = "appointments" | "conversations" | "messages";

export type ChangeFilter = { event: "*"; schema: "public"; table: ChangeTable };

/** The part of a realtime channel this app uses. The payload of a change is never exposed. */
export type ChangeChannel = {
  on(filter: ChangeFilter, onEvent: () => void): void;
  subscribe(onStatus: (status: string) => void): void;
};

export type ChangeClient = {
  channel(name: string): ChangeChannel;
  removeChannel(channel: ChangeChannel): void;
};

/**
 * Calls `onChange` on every change of any of the tables and on every successful
 * (re)subscription, so changes missed while disconnected are caught up. Returns the cleanup.
 */
export function subscribeTableChanges(
  client: ChangeClient,
  channelName: string,
  tables: readonly ChangeTable[],
  onChange: () => void,
): () => void {
  let active = true;
  const notify = () => {
    if (active) onChange();
  };
  const channel = client.channel(channelName);
  for (const table of tables) {
    channel.on({ event: "*", schema: "public", table }, notify);
  }
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") notify();
  });
  return () => {
    active = false;
    client.removeChannel(channel);
  };
}
