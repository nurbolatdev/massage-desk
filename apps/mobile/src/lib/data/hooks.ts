import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { api, unwrap } from "@/lib/api";

import type { AppointmentAction } from "./appointmentActions";
import { postAppointmentAction, rescheduleAppointment, withStatus } from "./appointmentActions";
import type { AppointmentListItem } from "./appointments";
import { fetchAppointment, fetchAppointments, toAppointment, toAppointments } from "./appointments";
import { cardLoad, isAppointmentNotFound } from "./appointmentCard";
import type { BookInput } from "./booking";
import { bookAppointment, fetchServices, fetchSlots, searchClients } from "./booking";
import { isDay, localDay, nextDay } from "./days";
import { queryKeys } from "./queryKeys";
import type { CreateServiceBody, Service, UpdateServiceBody } from "./services";
import { createService, updateService, upsertService } from "./services";
import type { CreateTimeOffInput } from "./timeOff";
import type { TimeOffItem } from "./timeOff";
import { createTimeOff, deleteTimeOff, fetchTimeOff, toTimeOffPeriods, withoutTimeOff } from "./timeOff";
import { periodView, upcomingPeriods, upcomingWindows } from "./timeOffList";
import { fetchWorkingHours, workingWindowsOfDay } from "./workingHours";
import type { WorkingBlock, WorkingWindow } from "./workingHours";

const SETTINGS_STALE_TIME = 5 * 60 * 1000;
// Slots and search results go stale fast, so they must not outlive the session cache.
const SHORT_GC_TIME = 5 * 60 * 1000;

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.GET("/settings")),
    staleTime: SETTINGS_STALE_TIME,
  });
}

export function useAppointments(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.appointments.range(from, to),
    queryFn: () => fetchAppointments(api, from, to),
    // The cache keeps raw JSON; Dates are made here.
    select: toAppointments,
    enabled,
  });
}

export function useTimeOff(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.timeOff.range(from, to),
    queryFn: () => fetchTimeOff(api, from, to),
    // The cache keeps raw JSON; Dates are made here.
    select: toTimeOffPeriods,
    enabled,
  });
}

export function useWorkingHours(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.workingHours,
    queryFn: () => fetchWorkingHours(api),
    staleTime: SETTINGS_STALE_TIME,
    enabled,
  });
}

export function useTodayAppointments(now: Date) {
  const settings = useSettings();
  const timeZone = settings.data?.timeZone;
  const day = timeZone === undefined ? undefined : localDay(now, timeZone);
  const appointments = useAppointments(day ?? "", day ?? "", day !== undefined);
  const hours = useWorkingHours(day !== undefined);
  const workingWindows = useMemo<WorkingWindow[] | undefined>(
    () =>
      hours.data !== undefined && day !== undefined && timeZone !== undefined
        ? workingWindowsOfDay(hours.data.blocks, day, timeZone)
        : undefined,
    [hours.data, day, timeZone],
  );

  const refetch = () => {
    void settings.refetch();
    if (day !== undefined) {
      void appointments.refetch();
      void hours.refetch();
    }
  };

  // Working hours never block the screen: their error is not part of `error` / `refreshError`.
  return {
    timeZone,
    workingWindows,
    botEnabled: settings.data?.botEnabled,
    appointments: appointments.data,
    dataUpdatedAt: appointments.dataUpdatedAt,
    error: settings.error ?? appointments.error,
    refreshError: appointments.error,
    refetch,
  };
}

export function useScheduleRange(from: string | undefined, to: string | undefined) {
  const settings = useSettings();
  const known = from !== undefined && to !== undefined;
  const appointments = useAppointments(from ?? "", to ?? "", known);
  const timeOff = useTimeOff(from ?? "", to ?? "", known);
  const hours = useWorkingHours(known);

  const refetch = () => {
    void settings.refetch();
    if (known) {
      void appointments.refetch();
      void timeOff.refetch();
      void hours.refetch();
    }
  };

  // Working hours never block the screen: their error is not part of `error` / `refreshError`.
  const workingBlocks: WorkingBlock[] | undefined = hours.data?.blocks;
  return {
    timeZone: settings.data?.timeZone,
    workingBlocks,
    appointments: appointments.data,
    timeOff: timeOff.data,
    dataUpdatedAt: appointments.dataUpdatedAt,
    error: settings.error ?? appointments.error ?? timeOff.error,
    refreshError: appointments.error ?? timeOff.error,
    refetch,
  };
}

export function useTomorrowAppointments(now: Date, enabled: boolean) {
  const settings = useSettings();
  const timeZone = settings.data?.timeZone;
  const day = timeZone === undefined ? undefined : nextDay(localDay(now, timeZone));
  const appointments = useAppointments(day ?? "", day ?? "", enabled && day !== undefined);
  return { appointments: appointments.data };
}

export function useEnableBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.PATCH("/settings", { body: { botEnabled: true } })),
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.settings, settings);
      // Who is waiting for the master depends on whether the bot is on.
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    },
  });
}

export function useAppointmentAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: AppointmentAction }) =>
      postAppointmentAction(api, id, action),
    // Fail fast when offline instead of pausing the request with the sheet stuck on "busy".
    networkMode: "always",
    onSuccess: (result) => {
      queryClient.setQueriesData<AppointmentListItem[]>(
        { queryKey: queryKeys.appointments.all },
        (items) => withStatus(items, result.id, result.status),
      );
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.appointment.all }),
      ]),
  });
}

export function useRescheduleAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, start, notifyClient }: { id: string; start: string; notifyClient: boolean }) =>
      rescheduleAppointment(api, id, start, notifyClient),
    networkMode: "always",
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.appointment.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
      ]),
  });
}

export function useCreateTimeOff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTimeOffInput) => createTimeOff(api, input),
    networkMode: "always",
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.timeOff.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
      ]),
  });
}

export function useDeleteTimeOff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteTimeOff(api, id),
    networkMode: "always",
    onSuccess: (_, id) => {
      queryClient.setQueriesData<TimeOffItem[]>({ queryKey: queryKeys.timeOff.all }, (items) =>
        withoutTimeOff(items, id),
      );
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.timeOff.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
      ]),
  });
}

/** Current and future time off, as row views; covers everything the server can hold. */
export function useUpcomingTimeOff(now: Date) {
  const settings = useSettings();
  const timeZone = settings.data?.timeZone;
  const today = timeZone === undefined ? undefined : localDay(now, timeZone);
  const [first, second] = today === undefined ? [undefined, undefined] : upcomingWindows(today);
  const a = useTimeOff(first?.from ?? "", first?.to ?? "", today !== undefined);
  const b = useTimeOff(second?.from ?? "", second?.to ?? "", today !== undefined);
  const periods = useMemo(() => {
    const upcoming = upcomingPeriods([a.data, b.data], now);
    return timeZone === undefined ? undefined : upcoming?.map((p) => periodView(p, timeZone));
  }, [a.data, b.data, now, timeZone]);

  const refetch = () => {
    void settings.refetch();
    if (today !== undefined) {
      void a.refetch();
      void b.refetch();
    }
  };

  return {
    timeZone,
    periods,
    dataUpdatedAt: Math.min(a.dataUpdatedAt, b.dataUpdatedAt),
    error: settings.error ?? a.error ?? b.error,
    refreshError: a.error ?? b.error,
    refetch,
  };
}

export function useAppointment(id: string, day?: string) {
  const settings = useSettings();
  const valid = day !== undefined && isDay(day);
  const list = useAppointments(valid ? day : "", valid ? day : "", valid);
  const fromDay = list.data?.find((a) => a.id === id);
  // Ask the server for the appointment when there is no day, or the day's list does not have it.
  const byId = id !== "" && (!valid || (list.data !== undefined && fromDay === undefined));
  const one = useQuery({
    queryKey: queryKeys.appointment.one(id),
    queryFn: () => fetchAppointment(api, id),
    // The cache keeps raw JSON; Dates are made here.
    select: toAppointment,
    enabled: byId,
  });
  const appointment = byId ? one.data : fromDay;
  const gone = isAppointmentNotFound(one.error);
  const source = byId ? one : list;

  const refetch = () => {
    void settings.refetch();
    if (valid) void list.refetch();
    if (byId) void one.refetch();
  };

  const load = cardLoad({
    appointmentsLoaded: source.data !== undefined,
    settingsLoaded: settings.data !== undefined,
    settingsError: settings.error,
    appointmentsError: gone ? null : source.error,
  });

  return {
    appointment,
    notFound: id === "" || (byId && gone),
    hasData: load.hasData,
    timeZone: settings.data?.timeZone,
    error: load.error,
    refreshError: load.refreshError,
    dataUpdatedAt: source.dataUpdatedAt,
    refetch,
  };
}

export function useClient(clientId: string | undefined) {
  const id = clientId ?? "";
  return useQuery({
    queryKey: queryKeys.clients.one(id),
    queryFn: () => unwrap(api.GET("/clients/{id}", { params: { path: { id } } })),
    enabled: clientId !== undefined,
  });
}

export function useClientStats(clientId: string | undefined) {
  const id = clientId ?? "";
  return useQuery({
    queryKey: queryKeys.clients.stats(id),
    queryFn: () => unwrap(api.GET("/clients/{id}/stats", { params: { path: { id } } })),
    enabled: clientId !== undefined,
  });
}

export function useUpdateClientNotes(clientId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notes: string) =>
      unwrap(api.PATCH("/clients/{id}", { params: { path: { id: clientId } }, body: { notes } })),
    networkMode: "always",
    onSuccess: (client) => {
      queryClient.setQueryData(queryKeys.clients.one(clientId), client);
    },
  });
}

export function useServices() {
  return useQuery({
    queryKey: queryKeys.services,
    queryFn: () => fetchServices(api),
    staleTime: SETTINGS_STALE_TIME,
    select: (list) => list.filter((s) => s.active),
  });
}

/** All services, hidden ones included. Shares the cache entry with `useServices`. */
export function useAllServices() {
  return useQuery({
    queryKey: queryKeys.services,
    queryFn: () => fetchServices(api),
    staleTime: SETTINGS_STALE_TIME,
  });
}

function useServiceSaved() {
  const queryClient = useQueryClient();
  return {
    onSuccess: async (saved: Service) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.services });
      queryClient.setQueryData<Service[]>(queryKeys.services, (list) => upsertService(list, saved));
    },
    // The screen must not wait for the lists to reload, so this is not awaited.
    onSettled: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.services }),
        queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.appointment.all }),
      ]);
    },
  };
}

/** Creates a service and refreshes the services cache. */
export function useCreateService() {
  const saved = useServiceSaved();
  return useMutation({
    mutationFn: (body: CreateServiceBody) => createService(api, body),
    networkMode: "always",
    ...saved,
  });
}

/** Edit, hide or restore (`{ active }`) one service. */
export function useUpdateService() {
  const saved = useServiceSaved();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateServiceBody }) => updateService(api, id, body),
    networkMode: "always",
    ...saved,
  });
}

export function useSlots(serviceId: string | null, day: string | null, excludeAppointmentId?: string) {
  return useQuery({
    queryKey: queryKeys.slots.one(serviceId ?? "", day ?? "", excludeAppointmentId),
    queryFn: () => fetchSlots(api, serviceId ?? "", day ?? "", excludeAppointmentId),
    enabled: serviceId !== null && day !== null,
    staleTime: 0,
    gcTime: SHORT_GC_TIME,
  });
}

export function useClientSearch(q: string | null) {
  return useQuery({
    queryKey: queryKeys.clients.search(q ?? ""),
    queryFn: () => searchClients(api, q ?? ""),
    enabled: q !== null,
    gcTime: SHORT_GC_TIME,
  });
}

export function useBookAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BookInput) => bookAppointment(api, input),
    networkMode: "always",
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.clients.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.slots.all }),
      ]),
  });
}
