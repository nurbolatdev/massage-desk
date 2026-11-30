import {
  clearLastNotificationResponse,
  useLastNotificationResponse,
} from "expo-notifications";

export type PushTap = {
  key: string;
  data: unknown;
};

/**
 * Reads the most recent notification tap from `expo-notifications`, covering both
 * the tap that started the app and later taps while the app is open.
 */
export function useLastTap(): PushTap | null {
  const response = useLastNotificationResponse();
  if (response === undefined || response === null) {
    return null;
  }

  return {
    key: response.notification.request.identifier,
    data: response.notification.request.content.data,
  };
}

export function forgetLastTap(): void {
  try {
    clearLastNotificationResponse();
  } catch {
    // Unsupported runtime or missing native module stays silent.
  }
}
