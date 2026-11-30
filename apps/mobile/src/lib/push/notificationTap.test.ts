import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { cleanup, renderHook } from "@testing-library/react-native";

import { forgetLastTap, useLastTap } from "./notificationTap";

type MockNotificationResponse = {
  notification: {
    request: {
      identifier: string;
      content: {
        data?: Record<string, unknown>;
      };
    };
  };
};

const mockUseLastNotificationResponse =
  jest.fn<() => MockNotificationResponse | null | undefined>();
const mockClearLastNotificationResponse = jest.fn<() => void>();

jest.mock("expo-notifications", () => ({
  __esModule: true,
  useLastNotificationResponse: () => mockUseLastNotificationResponse(),
  clearLastNotificationResponse: () => mockClearLastNotificationResponse(),
}));

describe("notificationTap", () => {
  beforeEach(() => {
    mockUseLastNotificationResponse.mockReset();
    mockClearLastNotificationResponse.mockReset();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("returns null while the last notification response is undefined", async () => {
    mockUseLastNotificationResponse.mockReturnValue(undefined);

    const { result } = await renderHook(() => useLastTap());

    expect(result.current).toBeNull();
  });

  it("returns null when there is no notification response", async () => {
    mockUseLastNotificationResponse.mockReturnValue(null);

    const { result } = await renderHook(() => useLastTap());

    expect(result.current).toBeNull();
  });

  it("maps a notification response to key and the exact data object", async () => {
    const data = {
      type: "appointment_created",
      appointmentId: "123e4567-e89b-12d3-a456-426614174000",
    };
    mockUseLastNotificationResponse.mockReturnValue({
      notification: {
        request: {
          identifier: "notif-42",
          content: { data },
        },
      },
    });

    const { result } = await renderHook(() => useLastTap());

    expect(result.current).toEqual({
      key: "notif-42",
      data,
    });
    expect(result.current?.data).toBe(data);
  });

  it("clears the last notification response once and stays silent if the native call throws", () => {
    forgetLastTap();

    expect(mockClearLastNotificationResponse).toHaveBeenCalledTimes(1);

    mockClearLastNotificationResponse.mockImplementationOnce(() => {
      throw new Error("ExpoNotifications.clearLastNotificationResponse is not available");
    });

    expect(() => forgetLastTap()).not.toThrow();
    expect(mockClearLastNotificationResponse).toHaveBeenCalledTimes(2);
  });
});
