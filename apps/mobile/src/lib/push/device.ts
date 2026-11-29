import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications";
import * as SecureStore from "expo-secure-store";

import { api, unwrap } from "@/lib/api";

import {
  CHANNEL_ID,
  CHANNEL_NAME,
  createPushDevice,
  DEVICE_ID_KEY,
  type PushDeps,
} from "./pushDevice";

function projectId(): string | undefined {
  const fromExtra: unknown = Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof fromExtra === "string" && fromExtra.length > 0) {
    return fromExtra;
  }
  const fromEas = Constants.easConfig?.projectId;
  return typeof fromEas === "string" && fromEas.length > 0 ? fromEas : undefined;
}

export function deviceDeps(): PushDeps {
  return {
    supported: () =>
      Device.isDevice &&
      Constants.executionEnvironment !== ExecutionEnvironment.StoreClient &&
      projectId() !== undefined,
    async ensureChannel() {
      await setNotificationChannelAsync(CHANNEL_ID, {
        name: CHANNEL_NAME,
        importance: AndroidImportance.HIGH,
      });
    },
    async getPermission() {
      const { granted, canAskAgain } = await getPermissionsAsync();
      return { granted, canAskAgain };
    },
    async requestPermission() {
      const { granted, canAskAgain } = await requestPermissionsAsync();
      return { granted, canAskAgain };
    },
    async getToken() {
      const token = await getExpoPushTokenAsync({ projectId: projectId() });
      return token.data;
    },
    async register(token) {
      const created = await unwrap(
        api.POST("/devices", { body: { expoPushToken: token } }),
      );
      return created.id;
    },
    async remove(id) {
      await unwrap(api.DELETE("/devices/{id}", { params: { path: { id } } }));
    },
    store: {
      get: () => SecureStore.getItemAsync(DEVICE_ID_KEY),
      set: (id) => SecureStore.setItemAsync(DEVICE_ID_KEY, id),
      clear: () => SecureStore.deleteItemAsync(DEVICE_ID_KEY),
    },
  };
}

export const pushDevice = createPushDevice(deviceDeps());

export const registerDevice = () => pushDevice.register();

export const forgetDevice = () => pushDevice.forget();

export function showNotificationsWhileOpen(): void {
  try {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Unsupported runtime or missing native module stays silent.
  }
}
