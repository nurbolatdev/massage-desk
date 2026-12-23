import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ChatsScreen from "@/app/(tabs)/chats";
import type { Conversation } from "@/lib/data/conversations";
import { queryKeys } from "@/lib/data/queryKeys";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@/lib/api", () => ({
  api: { GET: (path: string, init?: unknown) => mockGet(path, init) },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const MORE_FAILED = "Не получилось загрузить ещё чаты. Попробуйте ещё раз.";
const REFRESH_FAILED = "Не получилось обновить чаты";

function chat(id: string, name: string, waiting = false): Conversation {
  return {
    id,
    clientId: `client-${id}`,
    clientName: name,
    clientPhone: "+77774102209",
    humanMode: waiting,
    windowClosesAt: null,
    waiting,
    lastMessage: { author: waiting ? "client" : "bot", preview: `Текст ${id}`, at: "2026-11-02T08:30:00+05:00" },
  };
}

const gulnara = chat("w1", "Гульнара Тлеуова", true);
const marat = chat("w2", "Марат Каримов", true);
const aigul = chat("r1", "Айгуль Сапарова");
const erzhan = chat("r2", "Ержан Бекенов");

const fullPage = (waiting: boolean) =>
  Array.from({ length: 50 }, (_, i) => chat(`p${i}`, `Клиент ${i}`, waiting));

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function failure(status: number) {
  return { error: { code: "INTERNAL" }, response: new Response(null, { status }) };
}

function offsetOf(init: unknown): number {
  return (init as { params: { query: { offset: number } } }).params.query.offset;
}

/** Answers settings, and each page of chats with what `page` returns for its offset. */
function answer(page: (offset: number) => unknown) {
  mockGet.mockImplementation(async (path, init) => {
    if (path === "/settings") return ok({ timeZone: "Asia/Tashkent", botEnabled: true, address: null });
    if (path === "/conversations") return page(offsetOf(init));
    throw new Error(`unexpected GET ${path}`);
  });
}

const list = (rows: Conversation[]) => answer(() => ok(rows));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
});

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <QueryClientProvider client={queryClient}>
        <ChatsScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

function chatOffsets() {
  return mockGet.mock.calls.filter(([path]) => path === "/conversations").map(([, init]) => offsetOf(init));
}

const refresh = () =>
  act(async () => {
    await queryClient.refetchQueries({ queryKey: queryKeys.conversations.list }).catch(() => undefined);
  });

const moreButton = () => screen.queryByRole("button", { name: "Показать ещё" });

describe("chats screen", () => {
  beforeEach(() => {
    onlineManager.setOnline(true);
    mockGet.mockReset();
    mockPush.mockReset();
    list([]);
  });

  afterEach(async () => {
    await cleanup();
    onlineManager.setOnline(true);
    queryClient.clear();
  });

  it("puts waiting chats and the others in their own blocks, in server order", async () => {
    list([gulnara, marat, aigul, erzhan]);
    await renderScreen();

    expect(await screen.findByText("Ждут вашего ответа")).toBeTruthy();
    expect(screen.getByText("Остальные чаты")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Нужна помощь · 2" })).toBeTruthy();
    const names = screen
      .getAllByText(/^(Гульнара Тлеуова|Марат Каримов|Айгуль Сапарова|Ержан Бекенов)$/)
      .map((n) => n.props.children);
    expect(names).toEqual(["Гульнара Тлеуова", "Марат Каримов", "Айгуль Сапарова", "Ержан Бекенов"]);
    expect(screen.getByText("«Текст w1»")).toBeTruthy();
    expect(screen.getByText("Текст r1")).toBeTruthy();
    expect(moreButton()).toBeNull();
  });

  it("opens the pressed chat, waiting or not", async () => {
    list([gulnara, aigul]);
    const user = userEvent.setup();
    await renderScreen();

    await user.press(await screen.findByRole("button", { name: /^Гульнара Тлеуова/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/chat/[id]", params: { id: "w1" } });

    await user.press(screen.getByRole("button", { name: /^Айгуль Сапарова/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/chat/[id]", params: { id: "r1" } });
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it("hides the other chats in the help filter and brings them back", async () => {
    list([gulnara, aigul]);
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Айгуль Сапарова");

    await user.press(screen.getByRole("tab", { name: "Нужна помощь · 1" }));
    expect(screen.queryByText("Айгуль Сапарова")).toBeNull();
    expect(screen.queryByText("Остальные чаты")).toBeNull();
    expect(screen.getByText("Гульнара Тлеуова")).toBeTruthy();

    await user.press(screen.getByRole("tab", { name: "Все" }));
    expect(screen.getByText("Айгуль Сапарова")).toBeTruthy();
  });

  it("drops both headings when nobody waits and says so in the help filter", async () => {
    list([aigul]);
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Айгуль Сапарова");

    expect(screen.queryByText("Ждут вашего ответа")).toBeNull();
    expect(screen.queryByText("Остальные чаты")).toBeNull();

    await user.press(screen.getByRole("tab", { name: "Нужна помощь" }));
    expect(screen.getByText("Никто не ждёт ответа")).toBeTruthy();
    expect(screen.getByText("Когда клиенту понадобится ваш ответ, чат появится здесь.")).toBeTruthy();
  });

  it("explains an empty list", async () => {
    await renderScreen();

    expect(await screen.findByText("Чатов пока нет")).toBeTruthy();
    expect(screen.getByText("Когда клиент напишет в WhatsApp, переписка появится здесь.")).toBeTruthy();
  });

  it("shows a loading skeleton under the filter", async () => {
    mockGet.mockImplementation(() => new Promise(() => undefined));
    await renderScreen();

    expect(screen.getByRole("progressbar", { name: "Загрузка" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Нужна помощь" })).toBeTruthy();
    expect(screen.queryByText("Чатов пока нет")).toBeNull();
  });

  it("offline without saved data explains that chats need internet", async () => {
    onlineManager.setOnline(false);
    await renderScreen();

    expect(await screen.findByText("Чаты появятся, когда телефон подключится к интернету.")).toBeTruthy();
    expect(chatOffsets()).toHaveLength(0);
  });

  it("offline with saved data keeps the rows and says when they were saved", async () => {
    list([aigul]);
    await renderScreen();
    await screen.findByText("Айгуль Сапарова");

    await act(async () => onlineManager.setOnline(false));

    expect(await screen.findByText(/^Показаны чаты, сохранённые в \d\d:\d\d\./)).toBeTruthy();
    expect(screen.getByText("Айгуль Сапарова")).toBeTruthy();
  });

  it("shows a load error and refetches on retry", async () => {
    answer(() => failure(500));
    const user = userEvent.setup();
    await renderScreen();

    expect(await screen.findByText("Не получилось загрузить чаты. Попробуйте ещё раз.")).toBeTruthy();
    list([aigul]);
    await user.press(screen.getByRole("button", { name: "Обновить" }));

    expect(await screen.findByText("Айгуль Сапарова")).toBeTruthy();
  });

  it("offers no retry to a forbidden account", async () => {
    answer(() => failure(403));
    await renderScreen();

    expect(await screen.findByText("Этот аккаунт не подключён к расписанию. Напишите Нурболату.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Обновить" })).toBeNull();
  });

  it("keeps the rows and warns when a refresh fails", async () => {
    list([aigul]);
    await renderScreen();
    await screen.findByText("Айгуль Сапарова");

    answer(() => failure(500));
    await refresh();

    expect(await screen.findByText(REFRESH_FAILED)).toBeTruthy();
    expect(screen.getByText("Айгуль Сапарова")).toBeTruthy();
  });

  it("loads the next page, and lets the master retry a failed one", async () => {
    let fail = true;
    answer((offset) => (offset === 0 ? ok(fullPage(false)) : fail ? failure(500) : ok([erzhan])));
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Клиент 0");

    await user.press(screen.getByRole("button", { name: "Показать ещё" }));
    expect(await screen.findByText(MORE_FAILED)).toBeTruthy();
    expect(screen.queryByText(REFRESH_FAILED)).toBeNull();

    fail = false;
    await user.press(screen.getByRole("button", { name: "Показать ещё" }));

    expect(await screen.findByText("Ержан Бекенов")).toBeTruthy();
    expect(chatOffsets()).toEqual([0, 50, 50]);
    expect(screen.queryByText(MORE_FAILED)).toBeNull();
    expect(moreButton()).toBeNull();
  });

  it("shows no refresh warning while a refresh runs after a failed next page", async () => {
    answer((offset) => (offset === 0 ? ok(fullPage(false)) : failure(500)));
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Клиент 0");
    await user.press(screen.getByRole("button", { name: "Показать ещё" }));
    await screen.findByText(MORE_FAILED);

    answer(() => new Promise(() => undefined));
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    });

    await waitFor(() => expect(screen.queryByText(MORE_FAILED)).toBeNull());
    expect(screen.queryByText(REFRESH_FAILED)).toBeNull();
    expect(screen.getByRole("button", { name: "Показать ещё" })).toBeDisabled();
  });

  it("says that the next page is loading", async () => {
    answer((offset) => (offset === 0 ? ok(fullPage(false)) : new Promise(() => undefined)));
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Клиент 0");

    await user.press(screen.getByRole("button", { name: "Показать ещё" }));

    expect(await screen.findByRole("button", { name: "Загрузка" })).toBeDisabled();
    expect(moreButton()).toBeNull();
  });

  it("cannot load more offline", async () => {
    list(fullPage(false));
    await renderScreen();
    await screen.findByText("Клиент 0");

    await act(async () => onlineManager.setOnline(false));

    expect(screen.getByRole("button", { name: "Показать ещё" })).toBeDisabled();
  });

  it("offers more in the help filter only when every loaded chat waits", async () => {
    list(fullPage(true));
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Клиент 0");
    await user.press(screen.getByRole("tab", { name: "Нужна помощь · 50" }));
    expect(moreButton()).toBeTruthy();

    list([...fullPage(true).slice(1), aigul]);
    await refresh();

    await waitFor(() => expect(moreButton()).toBeNull());
  });
});
