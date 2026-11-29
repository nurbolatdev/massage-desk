import { useEffect } from "react";

import { useSession } from "@/lib/auth/session";

import { registerDevice, showNotificationsWhileOpen } from "./device";

/**
 * Configures foreground notification display once and registers the phone for push
 * notifications once per app start and signed-in user. Renders nothing.
 */
export function PushRegistration() {
  const { status, session } = useSession();
  const userId = session?.user.id ?? null;
  const live = status === "signedIn" && userId !== null;

  useEffect(() => {
    showNotificationsWhileOpen();
  }, []);

  // Once per start and user; the server upsert makes repeats safe.
  useEffect(() => {
    if (live) {
      void registerDevice();
    }
  }, [live, userId]);

  return null;
}
