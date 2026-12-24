import type { SegmentFilter } from "./clients";
import type { ConversationFilter } from "./conversations";
import type { StatsPeriod } from "./stats";

export const queryKeys = {
  settings: ["settings"] as const,
  workingHours: ["workingHours"] as const,
  services: ["services"] as const,
  appointments: {
    all: ["appointments"] as const,
    range: (from: string, to: string) => ["appointments", from, to] as const,
  },
  timeOff: {
    all: ["timeOff"] as const,
    range: (from: string, to: string) => ["timeOff", from, to] as const,
  },
  slots: {
    all: ["slots"] as const,
    one: (serviceId: string, day: string, excludeAppointmentId?: string) =>
      excludeAppointmentId === undefined
        ? (["slots", serviceId, day] as const)
        : (["slots", serviceId, day, excludeAppointmentId] as const),
  },
  clients: {
    all: ["clients"] as const,
    lists: ["clients", "list"] as const,
    list: (term: string, segment: SegmentFilter) => ["clients", "list", term, segment] as const,
    summary: ["clients", "summary"] as const,
    one: (id: string) => ["clients", "one", id] as const,
    stats: (id: string) => ["clients", "stats", id] as const,
    history: (id: string) => ["clients", "history", id] as const,
    appointments: (id: string) => ["clients", "appointments", id] as const,
  },
  conversations: {
    all: ["conversations"] as const,
    lists: ["conversations", "list"] as const,
    list: (filter: ConversationFilter) => ["conversations", "list", filter] as const,
    summary: ["conversations", "summary"] as const,
    one: (id: string) => ["conversations", "one", id] as const,
    messages: (id: string) => ["conversations", "messages", id] as const,
  },
  stats: {
    all: ["stats"] as const,
    overview: (period: StatsPeriod, date?: string) =>
      ["stats", "overview", period, date ?? "today"] as const,
    activity: (period: StatsPeriod, date?: string) =>
      ["stats", "activity", period, date ?? "today"] as const,
  },
};
