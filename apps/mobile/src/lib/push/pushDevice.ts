export const CHANNEL_ID = "appointments";
export const CHANNEL_NAME = "Записи";
export const DEVICE_ID_KEY = "push.deviceId";
export const FORGET_TIMEOUT_MS = 3000;

export type PermissionState = {
  granted: boolean;
  canAskAgain: boolean;
};

export type RegisterResult = "registered" | "unsupported" | "denied" | "failed";

export type PushStore = {
  get(): Promise<string | null>;
  set(id: string): Promise<void>;
  clear(): Promise<void>;
};

export type PushDeps = {
  supported(): boolean;
  ensureChannel(): Promise<void>;
  getPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  getToken(): Promise<string>;
  register(token: string): Promise<string>;
  /** Current access token, or null when there is none. Must not throw. */
  getAccessToken?(): Promise<string | null>;
  /** Removes the device; `token` is the access token captured before sign-out. */
  remove(id: string, token: string | null): Promise<void>;
  store: PushStore;
  timeoutMs?: number;
};

export type PushDevice = {
  register(): Promise<RegisterResult>;
  forget(): Promise<void>;
};

/**
 * Coordinates push channel creation, permission check, token registration, and sign-out removal.
 * Public methods never throw; the push token is never stored locally or logged.
 */
export function createPushDevice(deps: PushDeps): PushDevice {
  let inFlight: Promise<RegisterResult> | null = null;
  const timeoutMs = deps.timeoutMs ?? FORGET_TIMEOUT_MS;

  const runRegister = async (): Promise<RegisterResult> => {
    try {
      await deps.ensureChannel();
    } catch {
      // Channel failure does not block registration.
    }

    try {
      if (!deps.supported()) {
        return "unsupported";
      }

      let permission = await deps.getPermission();
      if (!permission.granted && permission.canAskAgain) {
        permission = await deps.requestPermission();
      }
      if (!permission.granted) {
        return "denied";
      }

      const token = await deps.getToken();
      const id = await deps.register(token);
      await deps.store.set(id);
      return "registered";
    } catch {
      return "failed";
    }
  };

  const register = (): Promise<RegisterResult> => {
    if (inFlight !== null) {
      return inFlight;
    }
    const promise = runRegister().finally(() => {
      if (inFlight === promise) {
        inFlight = null;
      }
    });
    inFlight = promise;
    return promise;
  };

  const runForget = async (): Promise<void> => {
    // Taken before waiting for a running registration: it may finish after the
    // local sign-out, when the session (and its token) is already gone.
    let token: string | null = null;
    try {
      token = (await deps.getAccessToken?.()) ?? null;
    } catch {
      // No token: the device cannot be removed, the server keeps the row.
    }

    if (inFlight !== null) {
      try {
        await inFlight;
      } catch {
        // Registration resolves all errors, guard defensively.
      }
    }

    let id: string | null = null;
    try {
      id = await deps.store.get();
    } catch {
      return;
    }

    if (!id) {
      return;
    }

    try {
      await deps.store.clear();
    } catch {
      // Continue to remote removal even if local clear fails.
    }

    try {
      await deps.remove(id, token);
    } catch {
      // Ignore removal errors on sign-out.
    }
  };

  const forget = async (): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    });
    try {
      await Promise.race([runForget(), timeout]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  };

  return { register, forget };
}
