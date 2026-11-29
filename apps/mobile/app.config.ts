// EAS passes the path of the file variable GOOGLE_SERVICES_JSON; local runs work without it.
import type { ConfigContext, ExpoConfig } from "expo/config";

function hasRequiredFields(config: Partial<ExpoConfig>): config is ExpoConfig {
  return Boolean(config.name && config.slug);
}

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  if (!hasRequiredFields(config)) {
    throw new Error("app.json must set name and slug");
  }
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  if (!googleServicesFile) {
    return config;
  }
  return {
    ...config,
    android: {
      ...config.android,
      googleServicesFile,
    },
  };
}
