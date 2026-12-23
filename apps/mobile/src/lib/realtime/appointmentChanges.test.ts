import { describe, expect, it, jest } from "@jest/globals";
import { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/data/queryKeys";

import { invalidateAppointments } from "./appointmentChanges";

describe("invalidateAppointments", () => {
  it("invalidates appointment lists and single appointments, leaves settings alone", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.appointments.range("2026-11-03", "2026-11-03"), []);
    queryClient.setQueryData(queryKeys.slots.one("s1", "2026-11-03"), {});
    queryClient.setQueryData(queryKeys.appointment.one("a1"), {});
    queryClient.setQueryData(queryKeys.settings, {});
    await invalidateAppointments(queryClient);
    expect(queryClient.getQueryState(queryKeys.appointment.one("a1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.slots.one("s1", "2026-11-03"))?.isInvalidated).toBe(
      true,
    );
    expect(
      queryClient.getQueryState(queryKeys.appointments.range("2026-11-03", "2026-11-03"))
        ?.isInvalidated,
    ).toBe(true);
    expect(queryClient.getQueryState(queryKeys.settings)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
});
