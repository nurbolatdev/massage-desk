import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Notification, NotificationHandler } from "expo-notifications";

import { ApiError } from "@/lib/api/errors";

import { deviceDeps, showNotificationsWhileOpen } from "./device";
import { createPushDevice } from "./pushDevice";

type ApiCall = (path: string, init?: unknown) => Promise<unknown>;

const mockDevice = { isDevice: true };

const mockExecutionEnvironment = {
  Bare: "bare",
  Standalone: "standalone",
  StoreClient: "storeClient",
} as const;

const mockConstants: {
  executionEnvironment: string;
  expoConfig: { extra?: { eas?: { projectId?: string } } } | null;
  easConfig: { projectId?: string } | null;
} = {
  executionEnvironment: mockExecutionEnvironment.Standalone,
  expoConfig: { extra: { eas: { projectId: "project-from-config" } } },
  easConfig: null,
};

const mockSetNotificationChannelAsync =
  jest.fn<(channelId: string, channel: Record<string, unknown>) => Promise<unknown>>();
const mockGetPermissionsAsync =
  jest.fn<() => Promise<{ granted: boolean; canAskAgain: boolean }>>();
const mockRequestPermissionsAsync =
  jest.fn<() => Promise<{ granted: boolean; canAskAgain: boolean }>>();
const mockGetExpoPushTokenAsync =
  jest.fn<(options?: { projectId?: string }) => Promise<{ data: string }>>();
const mockSetNotificationHandler = jest.fn<(handler: NotificationHandler | null) => void>();

const mockGetItemAsync = jest.fn<(key: string) => Promise<string | null>>();
const mockSetItemAsync = jest.fn<(key: string, value: string) => Promise<void>>();
const mockDeleteItemAsync = jest.fn<(key: string) => Promise<void>>();

const mockSession: { token: string | null } = { token: null };
const mockFetch = jest.fn<(url: string, init?: RequestInit) => Promise<Response>>();

const mockPost = jest.fn<ApiCall>();
const mockDelete = jest.fn<ApiCall>();

jest.mock("expo-device", () => ({
  __esModule: true,
  get isDevice() {
    return mockDevice.isDevice;
  },
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  get default() {
    return mockConstants;
  },
  get ExecutionEnvironment() {
    return mockExecutionEnvironment;
  },
}));

jest.mock("expo-notifications", () => ({
  __esModule: true,
  AndroidImportance: { HIGH: 6 },
  setNotificationChannelAsync: (channelId: string, channel: Record<string, unknown>) =>
    mockSetNotificationChannelAsync(channelId, channel),
  getPermissionsAsync: () => mockGetPermissionsAsync(),
  requestPermissionsAsync: () => mockRequestPermissionsAsync(),
  getExpoPushTokenAsync: (options?: { projectId?: string }) =>
    mockGetExpoPushTokenAsync(options),
  setNotificationHandler: (handler: NotificationHandler | null) =>
    mockSetNotificationHandler(handler),
}));

jest.mock("expo-secure-store", () => ({
  __esModule: true,
  getItemAsync: (key: string) => mockGetItemAsync(key),
  setItemAsync: (key: string, value: string) => mockSetItemAsync(key, value),
  deleteItemAsync: (key: string) => mockDeleteItemAsync(key),
}));

jest.mock("@/lib/auth/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: mockSession.token === null ? null : { access_token: mockSession.token } },
      }),
    },
  },
}));

jest.mock("@/lib/api", () => ({
  apiBaseUrl: "https://api.test",
  api: {
    POST: (path: string, init?: unknown) => mockPost(path, init),
    DELETE: (path: string, init?: unknown) => mockDelete(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

describe("device push wiring", () => {
  beforeEach(() => {
    mockDevice.isDevice = true;
    mockConstants.executionEnvironment = mockExecutionEnvironment.Standalone;
    mockConstants.expoConfig = { extra: { eas: { projectId: "project-from-config" } } };
    mockConstants.easConfig = null;

    mockSetNotificationChannelAsync.mockReset();
    mockSetNotificationChannelAsync.mockResolvedValue(null);

    mockGetPermissionsAsync.mockReset();
    mockGetPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });

    mockRequestPermissionsAsync.mockReset();
    mockRequestPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });

    mockGetExpoPushTokenAsync.mockReset();
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: "ExponentPushToken[token-42]" });

    mockSetNotificationHandler.mockReset();

    mockGetItemAsync.mockReset();
    mockGetItemAsync.mockResolvedValue(null);

    mockSetItemAsync.mockReset();
    mockSetItemAsync.mockResolvedValue(undefined);

    mockDeleteItemAsync.mockReset();
    mockDeleteItemAsync.mockResolvedValue(undefined);

    mockPost.mockReset();
    mockPost.mockResolvedValue({
      data: { id: "device-42" },
      response: new Response(null, { status: 200 }),
    });

    mockSession.token = null;
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockDelete.mockReset();
    mockDelete.mockResolvedValue({
      data: undefined,
      response: new Response(null, { status: 204 }),
    });
  });

  it("creates the channel, fetches the token, registers the device and stores its id", async () => {
    const device = createPushDevice(deviceDeps());

    const result = await device.register();

    expect(result).toBe("registered");
    expect(mockSetNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(mockSetNotificationChannelAsync).toHaveBeenCalledWith("appointments", {
      name: "Записи",
      importance: 6,
    });
    const channelArg = mockSetNotificationChannelAsync.mock.calls[0]?.[1] ?? {};
    expect("sound" in channelArg).toBe(false);

    expect(mockGetExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: "project-from-config",
    });
    expect(mockPost).toHaveBeenCalledWith("/devices", {
      body: { expoPushToken: "ExponentPushToken[token-42]" },
    });
    expect(mockSetItemAsync).toHaveBeenCalledWith("push.deviceId", "device-42");
  });

  it("returns unsupported on an emulator, in Expo Go, or without a project id", async () => {
    mockDevice.isDevice = false;
    await expect(createPushDevice(deviceDeps()).register()).resolves.toBe("unsupported");

    mockDevice.isDevice = true;
    mockConstants.executionEnvironment = mockExecutionEnvironment.StoreClient;
    await expect(createPushDevice(deviceDeps()).register()).resolves.toBe("unsupported");

    mockConstants.executionEnvironment = mockExecutionEnvironment.Standalone;
    mockConstants.expoConfig = { extra: {} };
    mockConstants.easConfig = null;
    await expect(createPushDevice(deviceDeps()).register()).resolves.toBe("unsupported");

    expect(mockGetPermissionsAsync).not.toHaveBeenCalled();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("returns failed and stores nothing when POST /devices returns 500 or fetch throws", async () => {
    mockPost.mockResolvedValueOnce({
      error: { code: "INTERNAL" },
      response: new Response(null, { status: 500 }),
    });
    await expect(createPushDevice(deviceDeps()).register()).resolves.toBe("failed");

    mockPost.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(createPushDevice(deviceDeps()).register()).resolves.toBe("failed");

    expect(mockSetItemAsync).not.toHaveBeenCalled();
  });

  it("clears local storage on forget() and sends nothing without a session token", async () => {
    mockGetItemAsync.mockResolvedValue("device-42");

    await createPushDevice(deviceDeps()).forget();

    expect(mockDeleteItemAsync).toHaveBeenCalledWith("push.deviceId");
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("removes the device with the access token captured before sign-out", async () => {
    mockGetItemAsync.mockResolvedValue("device-42");
    mockSession.token = "access-1";

    await createPushDevice(deviceDeps()).forget();

    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(createPushDevice(deviceDeps()).forget()).resolves.toBeUndefined();
  });

  describe("remove", () => {
    it("sends DELETE to the normalised API URL with the bearer token", async () => {
      await deviceDeps().remove("device-42", "access-1");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] ?? [];
      expect(url).toBe("https://api.test/devices/device-42");
      expect(init).toMatchObject({
        method: "DELETE",
        headers: { Authorization: "Bearer access-1" },
      });
    });

    it("rejects with ApiError when the server answers with an error", async () => {
      mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

      await expect(deviceDeps().remove("device-42", "access-1")).rejects.toBeInstanceOf(ApiError);
    });

    it("sends nothing without a token", async () => {
      await deviceDeps().remove("device-42", null);

      expect(mockFetch).not.toHaveBeenCalled();
      expect(mockDelete).not.toHaveBeenCalled();
    });
  });

  it("registers a foreground handler that shows notifications with sound and no badge", async () => {
    showNotificationsWhileOpen();

    expect(mockSetNotificationHandler).toHaveBeenCalledTimes(1);
    const handler = mockSetNotificationHandler.mock.calls[0]?.[0];
    expect(handler).toBeDefined();

    const behavior = await handler?.handleNotification({} as Notification);
    expect(behavior).toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });
});
