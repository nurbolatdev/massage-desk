import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import type { ConfigContext, ExpoConfig } from "expo/config";

import appConfig from "../../app.config";
import appJson from "../../app.json";

const baseConfig = appJson.expo as unknown as ExpoConfig;

function resolveConfig(): ExpoConfig {
  const context: ConfigContext = {
    config: baseConfig,
    projectRoot: "",
    staticConfigPath: null,
    packageJsonPath: null,
  };
  return appConfig(context);
}

describe("appConfig", () => {
  const originalEnv = process.env.GOOGLE_SERVICES_JSON;

  beforeEach(() => {
    delete process.env.GOOGLE_SERVICES_JSON;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.GOOGLE_SERVICES_JSON;
    } else {
      process.env.GOOGLE_SERVICES_JSON = originalEnv;
    }
  });

  it("returns app.json config unchanged when GOOGLE_SERVICES_JSON is unset", () => {
    const result = resolveConfig();

    expect(result).toEqual(appJson.expo);
    expect(result.android?.googleServicesFile).toBeUndefined();
    expect("googleServicesFile" in (result.android ?? {})).toBe(false);
  });

  it("treats an empty GOOGLE_SERVICES_JSON the same as unset", () => {
    process.env.GOOGLE_SERVICES_JSON = "";

    const result = resolveConfig();

    expect(result).toEqual(appJson.expo);
    expect(result.android?.googleServicesFile).toBeUndefined();
    expect("googleServicesFile" in (result.android ?? {})).toBe(false);
  });

  it("sets android.googleServicesFile when GOOGLE_SERVICES_JSON is provided", () => {
    process.env.GOOGLE_SERVICES_JSON = "/tmp/google-services.json";

    const result = resolveConfig();

    expect(result.android?.googleServicesFile).toBe("/tmp/google-services.json");
    expect(result.android?.package).toBe(appJson.expo.android.package);
    expect(result.android?.adaptiveIcon).toEqual(appJson.expo.android.adaptiveIcon);
  });

  it("configures the expo-notifications plugin and bumps the version to 1.2.0", () => {
    expect(appJson.expo.version).toBe("1.2.0");

    const notificationPlugins = appJson.expo.plugins.filter((entry) =>
      Array.isArray(entry) ? entry[0] === "expo-notifications" : entry === "expo-notifications",
    );

    expect(notificationPlugins).toHaveLength(1);
    expect(notificationPlugins[0]).toEqual([
      "expo-notifications",
      {
        icon: "./assets/android-icon-monochrome.png",
        color: "#1F6F5C",
        defaultChannel: "appointments",
      },
    ]);
  });
});
