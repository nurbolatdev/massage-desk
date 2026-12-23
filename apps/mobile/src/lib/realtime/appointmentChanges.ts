import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/data/queryKeys";

export async function invalidateAppointments(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.appointment.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
  ]);
}
