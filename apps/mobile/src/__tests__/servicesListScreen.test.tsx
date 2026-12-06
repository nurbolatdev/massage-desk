import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { components } from "@massage-desk/api-types";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ServicesListScreen from "@/app/services/index";
import { queryKeys } from "@/lib/data/queryKeys";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack, replace: jest.fn(), push: mockPush }),
}));

jest.mock("@/lib/api", () => ({
  api: { GET: (path: string, init?: unknown) => mockGet(path, init) },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

type Service = components["schemas"]["ServiceResponse"];

const back: Service = { id: "s1", name: "Массаж спины", durationMin: 60, price: 8000, active: true, sortOrder: 1 };
const full: Service = { id: "s2", name: "Общий массаж", durationMin: 90, price: 12000, active: true, sortOrder: 2 };
const legs: Service = { id: "s3", name: "Массаж ног", durationMin: 45, price: 6000, active: false, sortOrder: 3 };

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function failure(status: number) {
  return { error: { code: "INTERNAL" }, response: new Response(null, { status }) };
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
        <ServicesListScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

function answer(list: Service[]) {
  mockGet.mockImplementation(async (path) => {
    if (path === "/services") return ok(list);
    throw new Error(`unexpected GET ${path}`);
  });
}

function failAll(status: number) {
  mockGet.mockImplementation(async () => failure(status));
}

function serviceCalls() {
  return mockGet.mock.calls.filter(([path]) => path === "/services");
}

describe("services list screen", () => {
  beforeEach(() => {
    onlineManager.setOnline(true);
    mockGet.mockReset();
    mockBack.mockReset();
    mockPush.mockReset();
    answer([]);
  });

  afterEach(async () => {
    await cleanup();
    onlineManager.setOnline(true);
    queryClient.clear();
  });

  it("lists active and hidden services in server order with length and price", async () => {
    answer([back, full, legs]);
    await renderScreen();

    expect(await screen.findByText("Массаж спины")).toBeTruthy();
    expect(screen.getByText(/^60\s?мин · 8\s000\s₸$/)).toBeTruthy();
    expect(screen.getByText(/^90\s?мин · 12\s000\s₸$/)).toBeTruthy();
    expect(screen.getByText(/^45\s?мин · 6\s000\s₸$/)).toBeTruthy();

    const names = screen.getAllByText(/^(Массаж спины|Общий массаж|Массаж ног)$/).map((n) => n.props.children);
    expect(names).toEqual(["Массаж спины", "Общий массаж", "Массаж ног"]);
  });

  it("marks only the hidden service", async () => {
    answer([back, legs]);
    await renderScreen();
    await screen.findByText("Массаж ног");

    expect(screen.getAllByText("Скрыта — бот не предлагает")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Массаж ног.*скрыта — бот не предлагает/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Массаж спины, [^а]*$/ })).toBeTruthy();
  });

  it("opens the service from a row and the new service from the add button", async () => {
    answer([back, legs]);
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Массаж спины");

    await user.press(screen.getByRole("button", { name: /^Массаж спины/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/services/[id]", params: { id: "s1" } });

    await user.press(screen.getByRole("button", { name: "Добавить услугу" }));
    expect(mockPush).toHaveBeenCalledWith("/services/new");
  });

  it("goes back from the header", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText(/Услуг пока нет/);

    await user.press(screen.getByLabelText("Назад"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("explains an empty list and keeps the add button", async () => {
    await renderScreen();

    expect(await screen.findByText("Услуг пока нет. Без них клиенты не смогут записаться.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Добавить услугу" })).toBeTruthy();
  });

  it("shows a loading skeleton and keeps the add button", async () => {
    mockGet.mockImplementation(() => new Promise(() => undefined));
    await renderScreen();

    expect(screen.getByRole("progressbar", { name: "Загрузка" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Добавить услугу" })).toBeTruthy();
  });

  it("offline without saved data explains that the list needs internet", async () => {
    onlineManager.setOnline(false);
    await renderScreen();

    expect(await screen.findByText("Услуги появятся, когда телефон подключится к интернету.")).toBeTruthy();
    expect(serviceCalls()).toHaveLength(0);
  });

  it("offline with saved data keeps the rows and says why changes wait", async () => {
    answer([back]);
    await renderScreen();
    await screen.findByText("Массаж спины");

    onlineManager.setOnline(false);

    expect(
      await screen.findByText("Добавить или изменить услугу можно, когда телефон подключится к интернету."),
    ).toBeTruthy();
    expect(screen.getByText("Массаж спины")).toBeTruthy();
  });

  it("shows a load error and refetches on retry", async () => {
    failAll(500);
    const user = userEvent.setup();
    await renderScreen();

    expect(await screen.findByText("Не получилось загрузить услуги. Попробуйте ещё раз.")).toBeTruthy();
    const before = serviceCalls().length;

    await user.press(screen.getByRole("button", { name: "Обновить" }));

    await waitFor(() => expect(serviceCalls().length).toBeGreaterThan(before));
  });

  it("tells a forbidden account to write to the owner, without retry", async () => {
    failAll(403);
    await renderScreen();

    expect(await screen.findByText("Этот аккаунт не подключён к расписанию. Напишите Нурболату.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Обновить" })).toBeNull();
  });

  it("keeps the rows and warns when a refresh fails", async () => {
    answer([back]);
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Массаж спины");

    failAll(500);
    await queryClient.refetchQueries({ queryKey: queryKeys.services }).catch(() => undefined);

    expect(await screen.findByText("Не получилось обновить услуги")).toBeTruthy();
    expect(screen.getByText("Массаж спины")).toBeTruthy();

    answer([back]);
    const before = serviceCalls().length;
    await user.press(screen.getByRole("button", { name: "Обновить" }));
    await waitFor(() => expect(serviceCalls().length).toBeGreaterThan(before));
  });
});
