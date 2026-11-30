export const DAILY_SUMMARY_TYPE = "daily_summary";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenTarget =
  | { kind: "appointment"; id: string }
  | { kind: "today" };

/**
 * Resolves a push notification data payload (`{ type?, appointmentId? }`) to the screen
 * it should open. Payloads with a valid UUID `appointmentId` open the appointment card,
 * `{ type: "daily_summary" }` opens Today, and unknown or malformed payloads return `null`
 * so the app opens nothing extra.
 */
export function openTarget(data: unknown): OpenTarget | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return null;
  }

  if (
    "appointmentId" in data &&
    typeof data.appointmentId === "string" &&
    UUID_RE.test(data.appointmentId)
  ) {
    return { kind: "appointment", id: data.appointmentId };
  }

  if ("type" in data && data.type === DAILY_SUMMARY_TYPE) {
    return { kind: "today" };
  }

  return null;
}
