export const queryKeys = {
  settings: ["settings"] as const,
  clients: {
    all: ["clients"] as const,
    one: (id: string) => ["clients", id] as const,
    search: (q: string) => ["clients", "search", q] as const,
    stats: (id: string) => ["clients", id, "stats"] as const,
  },
  conversations: {
    all: ["conversations"] as const,
    summary: ["conversations", "summary"] as const,
    list: ["conversations", "list"] as const,
    one: (id: string) => ["conversations", "one", id] as const,
    messages: (id: string) => ["conversations", "messages", id] as const,
  },
  services: ["services"] as const,
  workingHours: ["workingHours"] as const,
  slots: {
    all: ["slots"] as const,
    one: (serviceId: string, day: string, excludeAppointmentId?: string) =>
      excludeAppointmentId === undefined
        ? (["slots", serviceId, day] as const)
        : (["slots", serviceId, day, excludeAppointmentId] as const),
  },
  appointments: {
    all: ["appointments"] as const,
    range: (from: string, to: string) => ["appointments", from, to] as const,
  },
  appointment: {
    all: ["appointment"] as const,
    one: (id: string) => ["appointment", id] as const,
  },
  timeOff: {
    all: ["timeOff"] as const,
    range: (from: string, to: string) => ["timeOff", from, to] as const,
  },
};
