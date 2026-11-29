import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";

import {
  CHANNEL_ID,
  CHANNEL_NAME,
  createPushDevice,
  DEVICE_ID_KEY,
  FORGET_TIMEOUT_MS,
  type PermissionState,
  type PushDeps,
} from "./pushDevice";

type FakeContext = {
  deps: PushDeps;
  calls: string[];
  setStoredId(id: string | null): void;
  getStoredId(): string | null;
};

function makeFakeDeps(overrides: Partial<PushDeps> = {}): FakeContext {
  const calls: string[] = [];
  let storedId: string | null = null;

  const baseDeps: PushDeps = {
    supported: jest.fn(() => {
      calls.push("supported");
      return true;
    }),
    ensureChannel: jest.fn(async () => {
      calls.push("ensureChannel");
    }),
    getPermission: jest.fn(async (): Promise<PermissionState> => {
      calls.push("getPermission");
      return { granted: true, canAskAgain: true };
    }),
    requestPermission: jest.fn(async (): Promise<PermissionState> => {
      calls.push("requestPermission");
      return { granted: true, canAskAgain: true };
    }),
    getToken: jest.fn(async () => {
      calls.push("getToken");
      return "ExponentPushToken[abc]";
    }),
    register: jest.fn(async (token: string) => {
      calls.push(`register(${token})`);
      return "device-1";
    }),
    remove: jest.fn(async (id: string) => {
      calls.push(`remove(${id})`);
    }),
    store: {
      get: jest.fn(async () => {
        calls.push("store.get");
        return storedId;
      }),
      set: jest.fn(async (id: string) => {
        calls.push(`store.set(${id})`);
        storedId = id;
      }),
      clear: jest.fn(async () => {
        calls.push("store.clear");
        storedId = null;
      }),
    },
  };

  return {
    deps: {
      ...baseDeps,
      ...overrides,
      store: overrides.store ?? baseDeps.store,
    },
    calls,
    setStoredId: (id) => {
      storedId = id;
    },
    getStoredId: () => storedId,
  };
}

describe("createPushDevice", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("exposes constants for channel, storage key and timeout", () => {
    expect(CHANNEL_ID).toBe("appointments");
    expect(CHANNEL_NAME).toBe("Записи");
    expect(DEVICE_ID_KEY).toBe("push.deviceId");
    expect(FORGET_TIMEOUT_MS).toBe(3000);
  });

  it("registers the device in order on the happy path without requesting permission when already granted", async () => {
    const fake = makeFakeDeps();
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("registered");
    expect(fake.deps.requestPermission).not.toHaveBeenCalled();
    expect(fake.calls).toEqual([
      "ensureChannel",
      "supported",
      "getPermission",
      "getToken",
      "register(ExponentPushToken[abc])",
      "store.set(device-1)",
    ]);
    expect(fake.getStoredId()).toBe("device-1");
  });

  it("requests permission once when undetermined and registers if granted", async () => {
    const fake = makeFakeDeps({
      getPermission: jest.fn(async () => ({ granted: false, canAskAgain: true })),
      requestPermission: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    });
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("registered");
    expect(fake.deps.requestPermission).toHaveBeenCalledTimes(1);
    expect(fake.deps.getToken).toHaveBeenCalledTimes(1);
    expect(fake.deps.register).toHaveBeenCalledWith("ExponentPushToken[abc]");
    expect(fake.deps.store.set).toHaveBeenCalledWith("device-1");
  });

  it("stops with denied when undetermined permission is refused", async () => {
    const fake = makeFakeDeps({
      getPermission: jest.fn(async () => ({ granted: false, canAskAgain: true })),
      requestPermission: jest.fn(async () => ({ granted: false, canAskAgain: false })),
    });
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("denied");
    expect(fake.deps.requestPermission).toHaveBeenCalledTimes(1);
    expect(fake.deps.getToken).not.toHaveBeenCalled();
    expect(fake.deps.register).not.toHaveBeenCalled();
    expect(fake.deps.store.set).not.toHaveBeenCalled();
  });

  it("returns denied without requesting permission when canAskAgain is false", async () => {
    const fake = makeFakeDeps({
      getPermission: jest.fn(async () => ({ granted: false, canAskAgain: false })),
    });
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("denied");
    expect(fake.deps.requestPermission).not.toHaveBeenCalled();
    expect(fake.deps.getToken).not.toHaveBeenCalled();
    expect(fake.deps.register).not.toHaveBeenCalled();
    expect(fake.deps.store.set).not.toHaveBeenCalled();
  });

  it("returns unsupported after creating the channel when supported() is false", async () => {
    const fake = makeFakeDeps({
      supported: jest.fn(() => false),
    });
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("unsupported");
    expect(fake.deps.ensureChannel).toHaveBeenCalledTimes(1);
    expect(fake.deps.getPermission).not.toHaveBeenCalled();
    expect(fake.deps.requestPermission).not.toHaveBeenCalled();
    expect(fake.deps.getToken).not.toHaveBeenCalled();
  });

  it("continues registration when ensureChannel rejects", async () => {
    const fake = makeFakeDeps({
      ensureChannel: jest.fn(async () => {
        throw new Error("channel failed");
      }),
    });
    const device = createPushDevice(fake.deps);

    const result = await device.register();

    expect(result).toBe("registered");
    expect(fake.deps.register).toHaveBeenCalledWith("ExponentPushToken[abc]");
    expect(fake.getStoredId()).toBe("device-1");
  });

  it("resolves with failed when getToken, register, or store.set rejects", async () => {
    const tokenFail = makeFakeDeps({
      getToken: jest.fn(async () => {
        throw new Error("FCM unavailable");
      }),
    });
    await expect(createPushDevice(tokenFail.deps).register()).resolves.toBe("failed");

    const registerFail = makeFakeDeps({
      register: jest.fn(async () => {
        throw new ApiError("network");
      }),
    });
    await expect(createPushDevice(registerFail.deps).register()).resolves.toBe("failed");

    const storeFail = makeFakeDeps({
      store: {
        get: jest.fn(async () => null),
        set: jest.fn(async () => {
          throw new Error("keystore locked");
        }),
        clear: jest.fn(async () => undefined),
      },
    });
    await expect(createPushDevice(storeFail.deps).register()).resolves.toBe("failed");
  });

  it("deduplicates two parallel register() calls into one token fetch and one POST", async () => {
    let releaseToken: (token: string) => void = () => undefined;
    const fake = makeFakeDeps({
      getToken: jest.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseToken = resolve;
          }),
      ),
    });
    const device = createPushDevice(fake.deps);

    const first = device.register();
    const second = device.register();

    await Promise.resolve();
    await Promise.resolve();
    releaseToken("ExponentPushToken[abc]");

    const [r1, r2] = await Promise.all([first, second]);

    expect(r1).toBe("registered");
    expect(r2).toBe("registered");
    expect(fake.deps.getToken).toHaveBeenCalledTimes(1);
    expect(fake.deps.register).toHaveBeenCalledTimes(1);
  });

  it("clears the stored id before calling remove on forget()", async () => {
    const fake = makeFakeDeps();
    fake.setStoredId("device-1");
    const device = createPushDevice(fake.deps);

    await device.forget();

    expect(fake.calls).toEqual(["store.get", "store.clear", "remove(device-1)"]);
    expect(fake.getStoredId()).toBeNull();
  });

  it("skips remove when no device id is stored", async () => {
    const fake = makeFakeDeps();
    const device = createPushDevice(fake.deps);

    await device.forget();

    expect(fake.deps.store.get).toHaveBeenCalledTimes(1);
    expect(fake.deps.store.clear).not.toHaveBeenCalled();
    expect(fake.deps.remove).not.toHaveBeenCalled();
  });

  it("resolves forget() when remove or store.get rejects", async () => {
    const removeFail = makeFakeDeps({
      remove: jest.fn(async () => {
        throw new Error("offline");
      }),
    });
    removeFail.setStoredId("device-1");
    await expect(createPushDevice(removeFail.deps).forget()).resolves.toBeUndefined();

    const getFail = makeFakeDeps({
      store: {
        get: jest.fn(async () => {
          throw new Error("secure store failed");
        }),
        set: jest.fn(async () => undefined),
        clear: jest.fn(async () => undefined),
      },
    });
    await expect(createPushDevice(getFail.deps).forget()).resolves.toBeUndefined();
    expect(getFail.deps.remove).not.toHaveBeenCalled();
  });

  it("waits for an in-flight registration on forget() and removes the id it stored", async () => {
    let releaseRegister: (id: string) => void = () => undefined;
    const fake = makeFakeDeps({
      register: jest.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseRegister = resolve;
          }),
      ),
    });
    const device = createPushDevice(fake.deps);

    const regPromise = device.register();
    const forgetPromise = device.forget();

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(fake.deps.remove).not.toHaveBeenCalled();

    releaseRegister("device-99");
    await Promise.all([regPromise, forgetPromise]);

    expect(fake.deps.store.set).toHaveBeenCalledWith("device-99");
    expect(fake.deps.store.clear).toHaveBeenCalledTimes(1);
    expect(fake.deps.remove).toHaveBeenCalledWith("device-99", null);
    expect(fake.getStoredId()).toBeNull();
  });

  it("resolves forget() after timeoutMs when remove never settles and still clears the stored id", async () => {
    jest.useFakeTimers();

    const fake = makeFakeDeps({
      timeoutMs: 500,
      remove: jest.fn(() => new Promise<void>(() => undefined)),
    });
    fake.setStoredId("device-1");
    const device = createPushDevice(fake.deps);

    let settled = false;
    const forgetPromise = device.forget().then(() => {
      settled = true;
    });

    await jest.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    expect(fake.deps.store.clear).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1);
    await forgetPromise;
    expect(settled).toBe(true);
  });

  it("removes a device registered after the timeout using the token captured earlier", async () => {
    jest.useFakeTimers();

    let sessionToken: string | null = "access-1";
    let releaseRegister: (id: string) => void = () => undefined;
    const fake = makeFakeDeps({
      timeoutMs: 500,
      getAccessToken: jest.fn(async () => sessionToken),
      register: jest.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseRegister = resolve;
          }),
      ),
    });
    const device = createPushDevice(fake.deps);

    const regPromise = device.register();
    await jest.advanceTimersByTimeAsync(0);
    const forgetPromise = device.forget();

    await jest.advanceTimersByTimeAsync(500);
    await forgetPromise;
    expect(fake.deps.remove).not.toHaveBeenCalled();

    // Local sign-out completes, then the slow POST finishes.
    sessionToken = null;
    releaseRegister("device-7");
    await regPromise;
    await jest.advanceTimersByTimeAsync(0);

    expect(fake.deps.remove).toHaveBeenCalledWith("device-7", "access-1");
    expect(fake.getStoredId()).toBeNull();
  });
});
