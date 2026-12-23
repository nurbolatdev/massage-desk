import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Session } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react-native";

import type { Status } from "@/lib/auth/sessionLogic";
import { queryKeys } from "@/lib/data/queryKeys";

import { ConversationsRealtime } from "./ConversationsRealtime";

type Filter = { event: string; schema: string; table: string };
type RawChannel = {
  on: (type: string, filter: Filter, onEvent: () => void) => void;
  subscribe: (onStatus: (status: string) => void) => void;
};

const mockOn = jest.fn<RawChannel["on"]>();
const mockSubscribe = jest.fn<RawChannel["subscribe"]>();
const mockChannel = jest.fn<(name: string) => RawChannel>();
const mockRemoveChannel = jest.fn<(channel: RawChannel) => Promise<void>>();

const mockSessionState: {
  status: Status;
  session: Session | null;
} = {
  status: "loading",
  session: null,
};

jest.mock("@/lib/auth/supabase", () => ({
  supabase: {
    channel: (name: string) => mockChannel(name),
    removeChannel: (channel: RawChannel) => mockRemoveChannel(channel),
  },
}));

jest.mock("@/lib/auth/session", () => ({
  useSession: () => ({
    status: mockSessionState.status,
    session: mockSessionState.session,
    signOut: jest.fn(),
  }),
}));

function makeSession(userId: string): Session {
  return {
    access_token: "token",
    refresh_token: "refresh",
    expires_in: 3600,
    token_type: "bearer",
    user: { id: userId } as Session["user"],
  };
}

const rawChannel: RawChannel = { on: mockOn, subscribe: mockSubscribe };
const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const APPOINTMENTS_KEY = queryKeys.appointments.range("2026-11-03", "2026-11-03");

function tree() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConversationsRealtime />
    </QueryClientProvider>
  );
}

function seed() {
  queryClient.setQueryData(queryKeys.conversations.summary, { waiting: 2 });
  queryClient.setQueryData(queryKeys.settings, {});
  queryClient.setQueryData(APPOINTMENTS_KEY, []);
}

function invalidated(key: readonly unknown[]) {
  return queryClient.getQueryState(key)?.isInvalidated;
}

function expectOnlyConversationsStale() {
  expect(invalidated(queryKeys.conversations.summary)).toBe(true);
  expect(invalidated(queryKeys.settings)).toBe(false);
  expect(invalidated(APPOINTMENTS_KEY)).toBe(false);
}

describe("ConversationsRealtime", () => {
  beforeEach(() => {
    mockOn.mockReset();
    mockSubscribe.mockReset();
    mockChannel.mockReset();
    mockChannel.mockReturnValue(rawChannel);
    mockRemoveChannel.mockReset();
    mockRemoveChannel.mockResolvedValue(undefined);
    mockSessionState.status = "signedIn";
    mockSessionState.session = makeSession("user-1");
    seed();
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
  });

  it("listens to conversations and messages on one channel", async () => {
    await render(tree());
    expect(mockChannel).toHaveBeenCalledTimes(1);
    expect(mockChannel.mock.calls[0]?.[0]).toMatch(/^conversations-changes-\d+$/);
    expect(mockOn.mock.calls.map(([type, filter]) => [type, filter])).toEqual([
      ["postgres_changes", { event: "*", schema: "public", table: "conversations" }],
      ["postgres_changes", { event: "*", schema: "public", table: "messages" }],
    ]);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  it("marks only the conversation data as stale on a change and on subscription", async () => {
    await render(tree());
    for (const [, , onEvent] of mockOn.mock.calls) {
      seed();
      await act(async () => onEvent());
      expectOnlyConversationsStale();
    }

    seed();
    await act(async () => mockSubscribe.mock.calls[0]?.[0]("SUBSCRIBED"));
    expectOnlyConversationsStale();
  });

  it("opens no channel while loading or signed out", async () => {
    mockSessionState.status = "loading";
    mockSessionState.session = null;
    const view = await render(tree());

    mockSessionState.status = "signedOut";
    await view.rerender(tree());

    expect(mockChannel).not.toHaveBeenCalled();
  });

  it("keeps one channel for the same user and removes it on unmount", async () => {
    const view = await render(tree());
    mockSessionState.session = makeSession("user-1");
    await view.rerender(tree());
    expect(mockChannel).toHaveBeenCalledTimes(1);
    expect(mockRemoveChannel).not.toHaveBeenCalled();

    await view.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledWith(rawChannel);
  });
});
