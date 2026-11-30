import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";

import { useSession } from "@/lib/auth/session";

import { forgetLastTap, useLastTap } from "./notificationTap";
import { openTarget } from "./openTarget";

/**
 * Opens the screen matching the latest notification tap once the user is signed in
 * (protected routes live behind `Stack.Protected` and cannot be opened while loading
 * or signed out), and clears the stored response so remounts do not reopen an old card.
 * Renders nothing.
 */
export function PushOpen() {
  const { status } = useSession();
  const router = useRouter();
  const tap = useLastTap();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (tap === null || status !== "signedIn" || handled.current === tap.key) {
      return;
    }

    handled.current = tap.key;
    forgetLastTap();

    const target = openTarget(tap.data);
    if (target === null) {
      return;
    }

    if (target.kind === "appointment") {
      router.push({ pathname: "/appointment/[id]", params: { id: target.id } });
    } else {
      router.navigate("/");
    }
  }, [tap, status, router]);

  return null;
}
