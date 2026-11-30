import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { cleanup, render } from "@testing-library/react-native";

import type { Status } from "@/lib/auth/sessionLogic";

import { PushOpen } from "./PushOpen";
import type { PushTap } from "./notificationTap";

const VALID_ID = "123e4567-e89b-12d3-a456-426614174000";
const SECOND_ID = "223e4567-e89b-12d3-a456-426614174000";

let mockTap: PushTap | null = null;
const mockForget = jest.fn<() => void>();
const mockPush = jest.fn<(href: unknown) => void>();
const mockNavigate = jest.fn<(href: unknown) => void>();

const mockSessionState: {
  status: Status;
} = {
  status: "loading",
};

jest.mock("./notificationTap", () => ({
  useLastTap: () => mockTap,
  forgetLastTap: () => mockForget(),
}));

jest.mock("@/lib/auth/session", () => ({
  useSession: () => ({
    status: mockSessionState.status,
    session: null,
    signOut: jest.fn(),
  }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate }),
}));

describe("PushOpen", () => {
  beforeEach(() => {
    mockTap = null;
    mockForget.mockReset();
    mockPush.mockReset();
    mockNavigate.mockReset();
    mockSessionState.status = "signedIn";
  });

  afterEach(async () => {
    await cleanup();
  });

  it("opens the appointment card and forgets the tap on a cold start when signed in", async () => {
    mockTap = {
      key: "tap-1",
      data: { type: "appointment_created", appointmentId: VALID_ID },
    };

    await render(<PushOpen />);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/appointment/[id]",
      params: { id: VALID_ID },
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("handles warm-start taps once per key and opens a second tap with a new key", async () => {
    const view = await render(<PushOpen />);

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockForget).not.toHaveBeenCalled();

    mockTap = {
      key: "tap-1",
      data: { type: "appointment_rescheduled", appointmentId: VALID_ID },
    };
    await view.rerender(<PushOpen />);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/appointment/[id]",
      params: { id: VALID_ID },
    });
    expect(mockForget).toHaveBeenCalledTimes(1);

    await view.rerender(<PushOpen />);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockForget).toHaveBeenCalledTimes(1);

    mockTap = {
      key: "tap-2",
      data: { type: "appointment_cancelled", appointmentId: SECOND_ID },
    };
    await view.rerender(<PushOpen />);

    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/appointment/[id]",
      params: { id: SECOND_ID },
    });
    expect(mockForget).toHaveBeenCalledTimes(2);
  });

  it("waits while loading and signedOut without forgetting, then opens once after sign-in", async () => {
    mockSessionState.status = "loading";
    mockTap = {
      key: "tap-before-login",
      data: { type: "appointment_created", appointmentId: VALID_ID },
    };

    const view = await render(<PushOpen />);

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockForget).not.toHaveBeenCalled();

    mockSessionState.status = "signedOut";
    await view.rerender(<PushOpen />);

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockForget).not.toHaveBeenCalled();

    mockSessionState.status = "signedIn";
    await view.rerender(<PushOpen />);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/appointment/[id]",
      params: { id: VALID_ID },
    });
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("navigates to Today for a daily_summary notification without pushing a card", async () => {
    mockTap = {
      key: "tap-summary",
      data: { type: "daily_summary" },
    };

    await render(<PushOpen />);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/");
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockForget).toHaveBeenCalledTimes(1);
  });

  it("forgets broken notification data once per tap without navigating or throwing", async () => {
    const brokenPayloads: unknown[] = [
      {},
      { appointmentId: 42 },
      { appointmentId: "abc" },
      null,
    ];

    const view = await render(<PushOpen />);

    for (let i = 0; i < brokenPayloads.length; i += 1) {
      mockTap = {
        key: `broken-${i}`,
        data: brokenPayloads[i],
      };
      await view.rerender(<PushOpen />);
      await view.rerender(<PushOpen />);
    }

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockForget).toHaveBeenCalledTimes(brokenPayloads.length);
  });
});
