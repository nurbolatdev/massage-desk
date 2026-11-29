import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Session } from "@supabase/supabase-js";
import { cleanup, render } from "@testing-library/react-native";

import type { Status } from "@/lib/auth/sessionLogic";

import { PushRegistration } from "./PushRegistration";
import type { RegisterResult } from "./pushDevice";

const mockRegisterDevice = jest.fn<() => Promise<RegisterResult>>();
const mockShowNotificationsWhileOpen = jest.fn<() => void>();

const mockSessionState: {
  status: Status;
  session: Session | null;
} = {
  status: "loading",
  session: null,
};

jest.mock("./device", () => ({
  registerDevice: () => mockRegisterDevice(),
  showNotificationsWhileOpen: () => mockShowNotificationsWhileOpen(),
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

describe("PushRegistration", () => {
  beforeEach(() => {
    mockRegisterDevice.mockReset();
    mockRegisterDevice.mockResolvedValue("registered");
    mockShowNotificationsWhileOpen.mockReset();
    mockSessionState.status = "loading";
    mockSessionState.session = null;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("registers once when signed in with a session and does not repeat on re-render for the same user", async () => {
    mockSessionState.status = "signedIn";
    mockSessionState.session = makeSession("user-1");

    const view = await render(<PushRegistration />);
    expect(mockRegisterDevice).toHaveBeenCalledTimes(1);

    mockSessionState.session = makeSession("user-1");
    await view.rerender(<PushRegistration />);
    expect(mockRegisterDevice).toHaveBeenCalledTimes(1);
  });

  it("registers again when the signed-in user id changes", async () => {
    mockSessionState.status = "signedIn";
    mockSessionState.session = makeSession("user-1");

    const view = await render(<PushRegistration />);
    expect(mockRegisterDevice).toHaveBeenCalledTimes(1);

    mockSessionState.session = makeSession("user-2");
    await view.rerender(<PushRegistration />);
    expect(mockRegisterDevice).toHaveBeenCalledTimes(2);
  });

  it("does not register while loading, signed out, or signed in offline without a session", async () => {
    mockSessionState.status = "loading";
    mockSessionState.session = null;
    const view = await render(<PushRegistration />);

    mockSessionState.status = "signedOut";
    mockSessionState.session = null;
    await view.rerender(<PushRegistration />);

    mockSessionState.status = "signedIn";
    mockSessionState.session = null;
    await view.rerender(<PushRegistration />);

    expect(mockRegisterDevice).not.toHaveBeenCalled();
  });

  it("configures foreground notifications once on mount", async () => {
    const view = await render(<PushRegistration />);
    expect(mockShowNotificationsWhileOpen).toHaveBeenCalledTimes(1);

    mockSessionState.status = "signedIn";
    mockSessionState.session = makeSession("user-1");
    await view.rerender(<PushRegistration />);
    expect(mockShowNotificationsWhileOpen).toHaveBeenCalledTimes(1);
  });
});
