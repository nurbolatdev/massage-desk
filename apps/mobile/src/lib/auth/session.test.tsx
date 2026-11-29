import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { AuthApiError, type AuthError, type Session } from "@supabase/supabase-js";
import { cleanup, renderHook } from "@testing-library/react-native";

import { SessionProvider, useSession } from "./session";

const session: Session = {
  access_token: "access-token",
  refresh_token: "refresh-token",
  expires_in: 3600,
  token_type: "bearer",
  user: { id: "user-1" } as Session["user"],
};

type GetSessionResult = {
  data: { session: Session | null };
  error: AuthError | null;
};

type SignOutOptions = {
  scope?: "global" | "local" | "others";
};

const mockGetSession = jest.fn<() => Promise<GetSessionResult>>();
const mockUnsubscribe = jest.fn<() => void>();
const mockOnAuthStateChange = jest.fn(() => ({
  data: { subscription: { unsubscribe: mockUnsubscribe } },
}));
const mockStartAutoRefresh = jest.fn<() => Promise<void>>();
const mockStopAutoRefresh = jest.fn<() => Promise<void>>();
const mockAuthSignOut = jest.fn<(options?: SignOutOptions) => Promise<{ error: AuthError | null }>>();
const mockForgetDevice = jest.fn<() => Promise<void>>();

jest.mock("./supabase", () => ({
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: () => mockOnAuthStateChange(),
      startAutoRefresh: () => mockStartAutoRefresh(),
      stopAutoRefresh: () => mockStopAutoRefresh(),
      signOut: (options?: SignOutOptions) => mockAuthSignOut(options),
    },
  },
}));

jest.mock("@/lib/push/device", () => ({
  forgetDevice: () => mockForgetDevice(),
}));

describe("SessionProvider signOut", () => {
  let calls: string[];

  beforeEach(() => {
    calls = [];

    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    mockUnsubscribe.mockReset();
    mockOnAuthStateChange.mockClear();

    mockStartAutoRefresh.mockReset();
    mockStartAutoRefresh.mockResolvedValue(undefined);

    mockStopAutoRefresh.mockReset();
    mockStopAutoRefresh.mockResolvedValue(undefined);

    mockForgetDevice.mockReset();
    mockForgetDevice.mockImplementation(async () => {
      calls.push("forgetDevice");
    });

    mockAuthSignOut.mockReset();
    mockAuthSignOut.mockImplementation(async () => {
      calls.push("supabase.auth.signOut");
      return { error: null };
    });
  });

  afterEach(async () => {
    await cleanup();
  });

  it("calls forgetDevice before local sign-out and returns true", async () => {
    const { result } = await renderHook(() => useSession(), { wrapper: SessionProvider });

    const signedOut = await result.current.signOut();

    expect(signedOut).toBe(true);
    expect(mockForgetDevice).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(calls).toEqual(["forgetDevice", "supabase.auth.signOut"]);
  });

  it("waits for a slow forgetDevice before running local sign-out", async () => {
    let releaseForget: () => void = () => undefined;
    mockForgetDevice.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          calls.push("forgetDevice");
          releaseForget = resolve;
        }),
    );

    const { result } = await renderHook(() => useSession(), { wrapper: SessionProvider });

    const signOutPromise = result.current.signOut();
    await Promise.resolve();

    expect(mockForgetDevice).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).not.toHaveBeenCalled();

    releaseForget();
    await expect(signOutPromise).resolves.toBe(true);

    expect(mockAuthSignOut).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(calls).toEqual(["forgetDevice", "supabase.auth.signOut"]);
  });

  it("still runs local sign-out and returns true when forgetDevice rejects", async () => {
    mockForgetDevice.mockImplementation(async () => {
      calls.push("forgetDevice");
      throw new Error("delete failed");
    });

    const { result } = await renderHook(() => useSession(), { wrapper: SessionProvider });

    const signedOut = await result.current.signOut();

    expect(signedOut).toBe(true);
    expect(mockForgetDevice).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(calls).toEqual(["forgetDevice", "supabase.auth.signOut"]);
  });

  it("returns false when local sign-out fails with a non-retryable error and getSession still has a session", async () => {
    mockAuthSignOut.mockImplementation(async () => {
      calls.push("supabase.auth.signOut");
      return { error: new AuthApiError("storage failure", 500, "unexpected_failure") };
    });
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = await renderHook(() => useSession(), { wrapper: SessionProvider });

    const signedOut = await result.current.signOut();

    expect(signedOut).toBe(false);
    expect(mockForgetDevice).toHaveBeenCalledTimes(1);
    expect(mockAuthSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(calls).toEqual(["forgetDevice", "supabase.auth.signOut"]);
  });
});
