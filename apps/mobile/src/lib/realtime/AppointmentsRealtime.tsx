import { invalidateAppointments } from "./appointmentChanges";
import type { ChangeTable } from "./tableChanges";
import { useTableChanges } from "./useTableChanges";

const CHANNEL_NAME = "appointments-changes";
const TABLES: readonly ChangeTable[] = ["appointments"];

/** Reloads the appointment lists when the table changes. Renders nothing. */
export function AppointmentsRealtime() {
  useTableChanges(CHANNEL_NAME, TABLES, invalidateAppointments);
  return null;
}
