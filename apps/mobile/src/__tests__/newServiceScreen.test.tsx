import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { components } from "@massage-desk/api-types";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import NewServiceScreen from "@/app/services/new";
import { queryKeys } from "@/lib/data/queryKeys";
import {
  NAME_EMPTY,
  PRICE_INVALID,
  serviceSaveErrorText,
} from "@/lib/data/serviceForm";
import { ApiError } from "@/lib/api/errors";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockPost = jest.fn<Call>();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack, replace: jest.fn(), push: jest.fn() }),
}));

jest.mock("@/lib/api", () => ({
  api: {
    GET: jest.fn(),
    POST: (path: string, init?: unknown) => mockPost(path, init),
    PATCH: jest.fn(),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

type Service = components["schemas"]["ServiceResponse"];

const created: Service = { id: "s9", name: "Массаж ног", durationMin: 45, price: 7000, active: true } as Service;
const existing: Service = { id: "s1", name: "Массаж спины", durationMin: 30, price: 5000, active: true } as Service;

function ok(data: unknown, status = 200) {
  return { data, response: new Response(null, { status }) };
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
        <NewServiceScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

function saveButton() {
  return screen.getByRole("button", { name: /^(Сохранить|Сохраняем…)$/ });
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Название"), "Массаж ног");
  await user.press(screen.getByRole("button", { name: "45 минут" }));
  await user.type(screen.getByLabelText("Цена, ₸"), "7 000");
}

describe("new service screen", () => {
  beforeEach(() => {
    onlineManager.setOnline(true);
    mockPost.mockReset();
    mockBack.mockReset();
    mockPost.mockResolvedValue(ok(created, 201));
  });

  afterEach(async () => {
    await cleanup();
    onlineManager.setOnline(true);
    queryClient.clear();
  });

  it("shows the empty form with 60 minutes selected and no switch", async () => {
    await renderScreen();

    expect(screen.getByText("Новая услуга")).toBeTruthy();
    expect(screen.getByText("Название")).toBeTruthy();
    expect(screen.getByText("Длительность, минут")).toBeTruthy();
    for (const minutes of ["30 минут", "45 минут", "60 минут", "90 минут", "120 минут"]) {
      expect(screen.getByRole("button", { name: minutes })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "60 минут" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText("Цена")).toBeTruthy();
    expect(screen.getByText("₸")).toBeTruthy();
    expect(saveButton()).toBeTruthy();
    expect(screen.queryByText("Что сказать клиенту")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows field messages for an empty form and clears the name message on typing", async () => {
    const user = userEvent.setup();
    await renderScreen();

    await user.press(saveButton());

    expect(screen.getByText(NAME_EMPTY)).toBeTruthy();
    expect(screen.getByText(PRICE_INVALID)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Название"), "М");

    expect(screen.queryByText(NAME_EMPTY)).toBeNull();
    expect(screen.getByText(PRICE_INVALID)).toBeTruthy();
  });

  it("saves a valid service, goes back and adds it to the cached list", async () => {
    const user = userEvent.setup();
    queryClient.setQueryData(queryKeys.services, [existing]);
    await renderScreen();

    await fillValid(user);
    await user.press(saveButton());

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith("/services", {
      body: { name: "Массаж ног", durationMin: 45, price: 7000 },
    });
    expect(queryClient.getQueryData<Service[]>(queryKeys.services)).toContainEqual(created);
  });

  it("shows a saving button while the request runs and sends it once", async () => {
    const user = userEvent.setup();
    mockPost.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    await fillValid(user);
    await user.press(saveButton());

    await waitFor(() => expect(screen.getByRole("button", { name: "Сохраняем…" })).toBeTruthy());
    expect(saveButton().props.accessibilityState).toMatchObject({ disabled: true });
    await user.press(saveButton());
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("explains and blocks saving when offline", async () => {
    const user = userEvent.setup();
    onlineManager.setOnline(false);
    await renderScreen();

    expect(await screen.findByText("Сохранить услугу можно, когда телефон подключится к интернету.")).toBeTruthy();
    expect(saveButton().props.accessibilityState).toMatchObject({ disabled: true });
    await user.press(saveButton());
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("shows the invalid text for a 400 and keeps what was typed", async () => {
    const user = userEvent.setup();
    mockPost.mockResolvedValue(fail(400, "INVALID_REQUEST"));
    await renderScreen();

    await fillValid(user);
    await user.press(saveButton());

    const text = serviceSaveErrorText("invalid", new ApiError("problem", { status: 400, code: "INVALID_REQUEST" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Название").props.value).toBe("Массаж ног");
  });

  it.each([401, 500])("shows the failed text for a %i and does not go back", async (status) => {
    const user = userEvent.setup();
    mockPost.mockResolvedValue(fail(status, "INTERNAL"));
    await renderScreen();

    await fillValid(user);
    await user.press(saveButton());

    const text = serviceSaveErrorText("failed", new ApiError("server", { status }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("shows the offline text when the request cannot reach the server and hides it on edit", async () => {
    const user = userEvent.setup();
    mockPost.mockRejectedValue(new TypeError("Network request failed"));
    await renderScreen();

    await fillValid(user);
    await user.press(saveButton());

    const text = serviceSaveErrorText("offline", new ApiError("network"));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Название"), "а");

    expect(screen.queryByText(text)).toBeNull();
  });
});
