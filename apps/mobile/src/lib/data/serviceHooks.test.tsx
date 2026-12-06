import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useAllServices, useCreateService, useServices, useUpdateService } from "./hooks";
import { queryKeys } from "./queryKeys";
import { serviceSaveErrorKind } from "./serviceForm";
import type { Service } from "./services";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPost = jest.fn<Call>();
const mockPatch = jest.fn<Call>();

jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    POST: (path: string, init?: unknown) => mockPost(path, init),
    PATCH: (path: string, init?: unknown) => mockPatch(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const DAY = "2026-11-03";

const visible: Service = { id: "a", name: "Массаж спины", durationMin: 60, price: 8000, active: true, sortOrder: 1 };
const hidden: Service = { id: "b", name: "Массаж ног", durationMin: 30, price: 4000, active: false, sortOrder: 2 };

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, gcTime: Infinity },
    mutations: { retry: false, gcTime: Infinity },
  },
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function invalidated(key: readonly unknown[]) {
  return queryClient.getQueryState(key)?.isInvalidated;
}

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

describe("service hooks", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
    queryClient.setQueryData(queryKeys.services, [visible, hidden]);
    queryClient.setQueryData(queryKeys.slots.one("a", DAY), {});
    queryClient.setQueryData(queryKeys.appointments.range(DAY, DAY), []);
    queryClient.setQueryData(queryKeys.appointment.one("x"), {});
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
  });

  it("useAllServices keeps hidden services, useServices drops them", async () => {
    const all = await renderHook(() => useAllServices(), { wrapper });
    const active = await renderHook(() => useServices(), { wrapper });
    await waitFor(() => expect(all.result.current.data).toEqual([visible, hidden]));
    await waitFor(() => expect(active.result.current.data).toEqual([visible]));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("create posts the body, appends to the cache and invalidates dependants", async () => {
    const created: Service = { id: "c", name: "Массаж шеи", durationMin: 20, price: 3000, active: true, sortOrder: 3 };
    mockPost.mockResolvedValue(ok(created));
    const { result } = await renderHook(() => useCreateService(), { wrapper });
    const body = { name: "Массаж шеи", durationMin: 20, price: 3000 };
    await act(async () => {
      await result.current.mutateAsync(body);
    });
    expect(mockPost).toHaveBeenCalledWith("/services", { body });
    expect(queryClient.getQueryData<Service[]>(queryKeys.services)?.at(-1)).toEqual(created);
    expect(invalidated(queryKeys.services)).toBe(true);
    expect(invalidated(queryKeys.slots.one("a", DAY))).toBe(true);
    expect(invalidated(queryKeys.appointments.range(DAY, DAY))).toBe(true);
    expect(invalidated(queryKeys.appointment.one("x"))).toBe(true);
  });

  it("hiding replaces the entry in place and useServices drops it", async () => {
    mockPatch.mockResolvedValue(ok({ ...visible, active: false }));
    const { result } = await renderHook(() => useUpdateService(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: "a", body: { active: false } });
    });
    expect(mockPatch).toHaveBeenCalledWith("/services/{id}", {
      params: { path: { id: "a" } },
      body: { active: false },
    });
    expect(queryClient.getQueryData<Service[]>(queryKeys.services)).toEqual([{ ...visible, active: false }, hidden]);
    mockGet.mockResolvedValue(ok([{ ...visible, active: false }, hidden]));
    const active = await renderHook(() => useServices(), { wrapper });
    const all = await renderHook(() => useAllServices(), { wrapper });
    await waitFor(() => expect(active.result.current.data).toEqual([]));
    await waitFor(() => expect(all.result.current.data).toHaveLength(2));
  });

  it("a 404 rejects as notFound, keeps the list and still invalidates", async () => {
    mockPatch.mockResolvedValue({
      error: { code: "SERVICE_NOT_FOUND", title: "Not found", status: 404 },
      response: new Response(null, { status: 404 }),
    });
    const { result } = await renderHook(() => useUpdateService(), { wrapper });
    let caught: unknown;
    await act(async () => {
      caught = await result.current.mutateAsync({ id: "zz", body: { name: "X" } }).catch((e: unknown) => e);
    });
    expect(serviceSaveErrorKind(caught)).toBe("notFound");
    expect(queryClient.getQueryData<Service[]>(queryKeys.services)).toEqual([visible, hidden]);
    expect(invalidated(queryKeys.services)).toBe(true);
  });
});
