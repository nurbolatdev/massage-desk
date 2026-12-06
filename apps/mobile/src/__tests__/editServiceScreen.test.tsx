import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { components } from "@massage-desk/api-types";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { TextInput } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import EditServiceScreen from "@/app/services/[id]";
import { ApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/data/queryKeys";
import { HIDDEN_HINT, serviceSaveErrorText } from "@/lib/data/serviceForm";
import {
  GONE_TITLE,
  LOAD_FAILED_TEXT,
  LOAD_OFFLINE_TEXT,
  SAVE_OFFLINE_TEXT,
} from "@/lib/data/serviceScreen";
import { FORBIDDEN_TEXT } from "@/lib/data/todayState";

type Call = (path: string, init?: unknown) => Promise<unknown>;
type Service = components["schemas"]["ServiceResponse"];

const mockGet = jest.fn<Call>();
const mockPatch = jest.fn<Call>();
const mockBack = jest.fn();
const mockParams = jest.fn<() => { id?: string }>();

jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack, replace: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams(),
}));

jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    POST: jest.fn(),
    PATCH: (path: string, init?: unknown) => mockPatch(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const s1 = { id: "s1", name: "Массаж спины", durationMin: 30, price: 5000, active: true } as Service;
const s2 = { id: "s2", name: "Классический массаж", durationMin: 60, price: 8000, active: true } as Service;
const s3 = { id: "s3", name: "Массаж стоп", durationMin: 75, price: 6000, active: false } as Service;
const s4 = { id: "s4", name: "Долгий массаж", durationMin: 5000, price: 9000, active: true } as Service;
const all = [s1, s2, s3];

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function fail(status: number, code: string) {
  return {
    error: { code, status, title: "Error", detail: "", instance: "/services" },
    response: new Response(null, { status }),
  };
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
});

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <QueryClientProvider client={queryClient}>
        <EditServiceScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

function saveButton() {
  return screen.getByRole("button", { name: /^(Сохранить|Сохраняем…)$/ });
}

describe("edit service screen", () => {
  beforeEach(() => {
    onlineManager.setOnline(true);
    mockGet.mockReset();
    mockPatch.mockReset();
    mockBack.mockReset();
    mockParams.mockReturnValue({ id: "s2" });
    mockGet.mockResolvedValue(ok(all));
    mockPatch.mockResolvedValue(ok(s2));
  });

  afterEach(async () => {
    await cleanup();
    onlineManager.setOnline(true);
    queryClient.clear();
    jest.restoreAllMocks();
  });

  it("shows the loaded service", async () => {
    await renderScreen();

    expect(await screen.findByDisplayValue("Классический массаж")).toBeTruthy();
    expect(screen.getByText("Услуга")).toBeTruthy();
    expect(screen.getByRole("button", { name: "60 минут" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText("Цена, ₸").props.value).toMatch(/^8\s000$/);
    expect(screen.getByRole("switch", { name: "Бот предлагает эту услугу" }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.queryByText(HIDDEN_HINT)).toBeNull();
  });

  it("saves nothing for an unchanged form and goes back", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByDisplayValue("Классический массаж");

    await user.press(saveButton());

    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("sends only the changed price", async () => {
    const user = userEvent.setup();
    await renderScreen();
    const price = await screen.findByLabelText("Цена, ₸");

    await user.clear(price);
    await user.type(price, "9000");
    await user.press(saveButton());

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockPatch).toHaveBeenCalledWith("/services/{id}", {
      params: { path: { id: "s2" } },
      body: { price: 9000 },
    });
  });

  it("exposes the offered label only on the switch", async () => {
    await renderScreen();
    await screen.findByDisplayValue("Классический массаж");

    expect(screen.getAllByLabelText("Бот предлагает эту услугу")).toHaveLength(1);
    const text = screen.getByText("Бот предлагает эту услугу");
    expect(text).toHaveProp("accessible", false);
    expect(text).toHaveProp("importantForAccessibility", "no");
  });

  it("hides a service through the switch", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByDisplayValue("Классический массаж");

    await user.press(screen.getByRole("switch", { name: "Бот предлагает эту услугу" }));
    expect(screen.getByText(HIDDEN_HINT)).toBeTruthy();
    await user.press(saveButton());

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockPatch).toHaveBeenCalledWith("/services/{id}", {
      params: { path: { id: "s2" } },
      body: { active: false },
    });
  });

  it("restores a hidden service and keeps its own duration chip", async () => {
    mockParams.mockReturnValue({ id: "s3" });
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByDisplayValue("Массаж стоп");

    const toggle = screen.getByRole("switch", { name: "Бот предлагает эту услугу" });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByText(HIDDEN_HINT)).toBeTruthy();
    expect(screen.getByRole("button", { name: "75 минут" }).props.accessibilityState).toMatchObject({ selected: true });

    await user.press(toggle);
    await user.press(saveButton());

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockPatch).toHaveBeenCalledWith("/services/{id}", {
      params: { path: { id: "s3" } },
      body: { active: true },
    });
  });

  it("shows a loading placeholder while the list loads", async () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    expect(await screen.findByLabelText("Загрузка")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
  });

  it("keeps the loading placeholders without extra padding", async () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    const placeholders = await screen.findByLabelText("Загрузка");
    expect(placeholders).toHaveStyle({ gap: 12 });
    expect(placeholders).not.toHaveStyle({ paddingHorizontal: 16 });
  });

  it("does not send a service whose duration is out of range", async () => {
    mockParams.mockReturnValue({ id: "s4" });
    mockGet.mockResolvedValue(ok([...all, s4]));
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByLabelText("Цена, ₸");
    const focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus");
    focus.mockClear();

    await user.press(saveButton());

    expect(mockPatch).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
  });

  it("sends one request for two presses in the same tick", async () => {
    mockPatch.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await renderScreen();
    const price = await screen.findByLabelText("Цена, ₸");
    await user.clear(price);
    await user.type(price, "9000");

    const button = saveButton();
    // two presses in one act, before isPending re-renders
    const press = button.props.onClick as () => void;
    await act(() => {
      press();
      press();
    });

    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it("shows a not-found block for an unknown id", async () => {
    mockParams.mockReturnValue({ id: "zzz" });
    const user = userEvent.setup();
    await renderScreen();

    expect(await screen.findByText(GONE_TITLE)).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "К списку услуг" }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("explains offline without a saved list and blocks saving with one", async () => {
    onlineManager.setOnline(false);
    await renderScreen();

    expect(await screen.findByText(LOAD_OFFLINE_TEXT)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
    await cleanup();

    queryClient.setQueryData(queryKeys.services, all);
    await renderScreen();

    expect(await screen.findByDisplayValue("Классический массаж")).toBeTruthy();
    expect(screen.getByText(SAVE_OFFLINE_TEXT)).toBeTruthy();
    expect(saveButton().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("shows a load error with a retry, and no retry for 403", async () => {
    const user = userEvent.setup();
    mockGet.mockResolvedValue(fail(500, "INTERNAL"));
    await renderScreen();

    expect(await screen.findByText(LOAD_FAILED_TEXT)).toBeTruthy();
    const calls = mockGet.mock.calls.length;
    await user.press(screen.getByRole("button", { name: "Обновить" }));
    await waitFor(() => expect(mockGet.mock.calls.length).toBeGreaterThan(calls));
    await cleanup();
    queryClient.clear();

    mockGet.mockResolvedValue(fail(403, "FORBIDDEN"));
    await renderScreen();

    expect(await screen.findByText(FORBIDDEN_TEXT)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Обновить" })).toBeNull();
  });

  it("shows the not-found save text for a 404 and does not go back", async () => {
    const user = userEvent.setup();
    mockPatch.mockResolvedValue(fail(404, "SERVICE_NOT_FOUND"));
    await renderScreen();
    const price = await screen.findByLabelText("Цена, ₸");

    await user.clear(price);
    await user.type(price, "9000");
    await user.press(saveButton());

    const text = serviceSaveErrorText("notFound", new ApiError("problem", { status: 404, code: "SERVICE_NOT_FOUND" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
