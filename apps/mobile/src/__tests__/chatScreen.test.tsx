import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ChatScreen from "@/app/chat/[id]";
import type { Conversation } from "@/lib/data/conversations";
import type { Message } from "@/lib/data/messages";
import { queryKeys } from "@/lib/data/queryKeys";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPatch = jest.fn<Call>();
const mockCall = jest.fn<(phone: string) => void>();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn<() => boolean>();
const mockParams = jest.fn<() => { id: string }>();
// Friday noon in Almaty.
const mockNow = new Date("2026-09-18T12:00:00+05:00");

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams(),
  useRouter: () => ({ canGoBack: mockCanGoBack, back: mockBack, replace: mockReplace }),
}));
jest.mock("@/lib/time/useNow", () => ({ useNow: () => mockNow }));
jest.mock("@/lib/contact", () => ({ callPhone: (phone: string) => mockCall(phone) }));
jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    PATCH: (path: string, init?: unknown) => mockPatch(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const BOT_SILENT = "Бот молчит. Отвечаете вы.";
const BOT_DISABLED = "Бот выключен в настройках. Отвечаете вы.";
const MODE_FAILED = "Не получилось переключить. Проверьте интернет и попробуйте ещё раз.";
const OLDER_FAILED = "Не получилось загрузить старые сообщения. Попробуйте ещё раз.";
const REFRESH_FAILED = "Не получилось обновить переписку";
const LOAD_ERROR = "Не получилось загрузить переписку. Попробуйте ещё раз.";

const chat: Conversation = {
  id: "chat-1",
  clientId: "client-1",
  clientName: "Гульнара Тлеуова",
  clientPhone: "+77051184021",
  humanMode: false,
  waiting: false,
  windowClosesAt: "2026-09-19T09:00:00+05:00",
  lastMessage: { author: "bot", preview: "Текст", at: "2026-09-17T09:00:00+05:00" },
};

const history: Message[] = [
  { id: "m4", at: "2026-09-18T09:15:00+05:00", author: "master", text: "Приходите" },
  { id: "m3", at: "2026-09-18T09:14:00+05:00", author: "bot", text: null },
  { id: "m2", at: "2026-09-18T09:13:00+05:00", author: "client", text: "Здравствуйте!" },
];

const page = (from: number, size: number): Message[] =>
  Array.from({ length: size }, (_, i) => ({
    id: `message-${from + i}`,
    at: "2026-09-18T09:12:00+05:00",
    author: "client",
    text: `Сообщение ${from + i}`,
  }));

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function failure(status = 500, code = "INTERNAL") {
  return { error: { code }, response: new Response(null, { status }) };
}

const pending = () => new Promise<never>(() => undefined);

interface Answers {
  conversation?: () => unknown;
  messages?: (before: string | undefined) => unknown;
  botEnabled?: boolean;
}

function serve({ conversation = () => ok(chat), messages = () => ok(history), botEnabled = true }: Answers = {}) {
  mockGet.mockImplementation(async (path, init) => {
    if (path === "/settings") return ok({ timeZone: "Asia/Almaty", botEnabled, address: null });
    if (path === "/conversations/{id}") return conversation();
    if (path === "/clients/{id}/stats") return ok({ nextAppointmentAt: "2026-09-22T09:00:00+05:00" });
    if (path === "/conversations/{id}/messages") {
      return messages((init as { params: { query: { before?: string } } }).params.query.before);
    }
    throw new Error(`unexpected GET ${path}`);
  });
}

const withChat = (changes: Partial<Conversation>) => serve({ conversation: () => ok({ ...chat, ...changes }) });

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
});

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <QueryClientProvider client={queryClient}>
        <ChatScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

async function renderLoaded() {
  await renderScreen();
  await screen.findByText("Здравствуйте!");
}

const refresh = () =>
  act(async () => {
    await queryClient.refetchQueries({ queryKey: queryKeys.conversations.all }).catch(() => undefined);
  });

const goOffline = () => act(async () => onlineManager.setOnline(false));
const tab = (name: "Бот" | "Я") => screen.getByRole("tab", { name });
const olderButton = () => screen.queryByRole("button", { name: "Показать раньше" });
const callButton = () => screen.queryByRole("button", { name: "Позвонить" });
const requested = (path: string) => mockGet.mock.calls.filter(([called]) => called === path);

beforeEach(() => {
  onlineManager.setOnline(true);
  mockGet.mockReset();
  mockPatch.mockReset();
  mockCall.mockReset();
  mockBack.mockReset();
  mockReplace.mockReset();
  mockCanGoBack.mockReset().mockReturnValue(true);
  mockParams.mockReset().mockReturnValue({ id: "chat-1" });
  serve();
});

afterEach(async () => {
  await cleanup();
  onlineManager.setOnline(true);
  queryClient.clear();
});

describe("chat screen", () => {
  it("shows the client, the next appointment and the messages, and calls", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    expect(screen.getByRole("header", { name: "Гульнара Тлеуова" })).toBeTruthy();
    expect(await screen.findByText("+7 705 118 40 21 · запись вт, 9:00")).toBeTruthy();
    expect(screen.getByLabelText(/^Клиент, /)).toBeTruthy();
    expect(screen.getByLabelText(/^Бот, /)).toBeTruthy();
    expect(screen.getByLabelText(/^Вы, /)).toBeTruthy();
    expect(screen.getByText("Сегодня")).toBeTruthy();
    expect(screen.getByText("Сообщение без текста")).toBeTruthy();

    await user.press(screen.getByRole("button", { name: "Позвонить" }));
    expect(mockCall).toHaveBeenCalledWith("+77051184021");
  });

  it.each<[string, boolean, boolean, string | null]>([
    ["the bot answers", false, true, null],
    ["the master answers", true, true, BOT_SILENT],
    ["the bot is switched off", false, false, BOT_DISABLED],
  ])("shows the right banner when %s", async (_, humanMode, botEnabled, banner) => {
    serve({ conversation: () => ok({ ...chat, humanMode }), botEnabled });
    await renderLoaded();

    expect(screen.queryByText(BOT_SILENT) !== null).toBe(banner === BOT_SILENT);
    expect(screen.queryByText(BOT_DISABLED) !== null).toBe(banner === BOT_DISABLED);
  });

  it.each<[string, string | null, RegExp | null]>([
    ["closed", "2026-09-17T09:00:00+05:00", /^Клиент писал больше суток назад\./],
    ["never opened", null, /^Клиент ещё не писал вам\./],
    ["open", "2026-09-19T09:00:00+05:00", null],
  ])("explains the window only when it is %s", async (_, windowClosesAt, text) => {
    withChat({ windowClosesAt });
    await renderLoaded();

    expect(screen.queryByText(/WhatsApp разрешает отправить только/) !== null).toBe(text !== null);
    if (text !== null) expect(screen.getByText(text)).toBeTruthy();
    expect(tab("Бот")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Выбрать шаблон" })).toBeNull();
    expect(screen.queryByPlaceholderText(/./) !== null).toBe(text === null);
  });

  it("loads older messages before the last one until a short page", async () => {
    serve({ messages: (before) => ok(before === undefined ? page(0, 50) : page(50, 10)) });
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Сообщение 0");

    await user.press(screen.getByRole("button", { name: "Показать раньше" }));

    await waitFor(() => expect(olderButton()).toBeNull());
    expect(mockGet).toHaveBeenCalledWith("/conversations/{id}/messages", {
      params: { path: { id: "chat-1" }, query: { limit: 50, before: "message-49" } },
    });
  });

  it("lets the master retry a failed older page", async () => {
    let fail = true;
    serve({ messages: (before) => (before === undefined ? ok(page(0, 50)) : fail ? failure() : ok(page(50, 1))) });
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Сообщение 0");

    await user.press(screen.getByRole("button", { name: "Показать раньше" }));
    expect(await screen.findByText(OLDER_FAILED)).toBeTruthy();
    expect(screen.queryByText(REFRESH_FAILED)).toBeNull();

    fail = false;
    await user.press(screen.getByRole("button", { name: "Показать раньше" }));
    await waitFor(() => expect(olderButton()).toBeNull());
    expect(screen.queryByText(OLDER_FAILED)).toBeNull();
  });

  it("says that older messages are loading", async () => {
    serve({ messages: (before) => (before === undefined ? ok(page(0, 50)) : pending()) });
    const user = userEvent.setup();
    await renderScreen();
    await screen.findByText("Сообщение 0");

    await user.press(screen.getByRole("button", { name: "Показать раньше" }));

    expect(await screen.findByRole("button", { name: "Загрузка" })).toBeDisabled();
  });

  it("cannot load older messages offline", async () => {
    serve({ messages: () => ok(page(0, 50)) });
    await renderScreen();
    await screen.findByText("Сообщение 0");

    await goOffline();

    expect(screen.getByRole("button", { name: "Показать раньше" })).toBeDisabled();
  });

  it("says that there are no messages yet", async () => {
    serve({ messages: () => ok([]) });
    await renderScreen();

    expect(await screen.findByText("Сообщений пока нет")).toBeTruthy();
  });

  it("shows a loading skeleton", async () => {
    mockGet.mockImplementation(pending);
    await renderScreen();

    expect(screen.getByRole("progressbar", { name: "Загрузка" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Чат" })).toBeTruthy();
    expect(callButton()).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("takes the header from the cached list while the history loads", async () => {
    queryClient.setQueryData(queryKeys.conversations.list, { pages: [[chat]], pageParams: [0] });
    serve({ conversation: pending, messages: pending });
    await renderScreen();

    expect(screen.getByRole("progressbar", { name: "Загрузка" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Гульнара Тлеуова" })).toBeTruthy();
    expect(callButton()).toBeTruthy();
    expect(tab("Бот")).toBeTruthy();
  });

  it("offline without saved data explains that the chat needs internet", async () => {
    onlineManager.setOnline(false);
    await renderScreen();

    expect(await screen.findByText("Переписка появится, когда телефон подключится к интернету.")).toBeTruthy();
    expect(requested("/conversations/{id}")).toHaveLength(0);
    expect(requested("/conversations/{id}/messages")).toHaveLength(0);
  });

  it("offline with saved data keeps the messages and the call", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await goOffline();

    expect(await screen.findByText(/^Показана переписка, сохранённая в \d{1,2}:\d\d\./)).toBeTruthy();
    expect(screen.getByText("Здравствуйте!")).toBeTruthy();
    expect(tab("Бот")).toBeDisabled();
    expect(tab("Я")).toBeDisabled();
    await user.press(screen.getByRole("button", { name: "Позвонить" }));
    expect(mockCall).toHaveBeenCalled();
  });

  it("shows a load error and loads the chat on retry", async () => {
    serve({ conversation: () => failure(), messages: () => failure() });
    const user = userEvent.setup();
    await renderScreen();
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();

    serve();
    await user.press(screen.getByRole("button", { name: "Обновить" }));

    expect(await screen.findByText("Здравствуйте!")).toBeTruthy();
  });

  it("offers no retry to a forbidden account", async () => {
    serve({ conversation: () => failure(403), messages: () => failure(403) });
    await renderScreen();

    expect(await screen.findByText("Этот аккаунт не подключён к расписанию. Напишите Нурболату.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Обновить" })).toBeNull();
  });

  it("keeps the messages and warns when a refresh fails", async () => {
    await renderLoaded();

    serve({ messages: () => failure() });
    await refresh();

    expect(await screen.findByText(REFRESH_FAILED)).toBeTruthy();
    expect(screen.getByText("Здравствуйте!")).toBeTruthy();
  });

  it.each<[string, string, boolean]>([
    ["the server does not know the chat", "chat-1", false],
    ["a listed chat is gone", "chat-1", true],
    ["there is no id", "", false],
  ])("says that the chat is not found when %s", async (_, id, listed) => {
    if (listed) queryClient.setQueryData(queryKeys.conversations.list, { pages: [[chat]], pageParams: [0] });
    mockParams.mockReturnValue({ id });
    const gone = () => failure(404, "CONVERSATION_NOT_FOUND");
    serve({ conversation: gone, messages: gone });
    await renderScreen();

    expect(await screen.findByText("Чат не найден")).toBeTruthy();
    expect(screen.getByText("Вернитесь к списку чатов и откройте его ещё раз.")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Чат" })).toBeTruthy();
    expect(callButton()).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("goes back, or to the chat list when there is nowhere to go back", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await user.press(screen.getByRole("button", { name: "Назад" }));
    expect(mockBack).toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();

    mockCanGoBack.mockReturnValue(false);
    await user.press(screen.getByRole("button", { name: "Назад" }));
    expect(mockReplace).toHaveBeenCalledWith("/chats");
  });
});

describe("chat screen: who answers", () => {
  it("shows the chosen side while it is being saved and keeps it", async () => {
    let answerPatch: () => void = () => undefined;
    mockPatch.mockImplementation(
      () =>
        new Promise((resolve) => {
          answerPatch = () => {
            withChat({ humanMode: true });
            resolve(ok({ ...chat, humanMode: true }));
          };
        }),
    );
    const user = userEvent.setup();
    await renderLoaded();

    await user.press(tab("Я"));

    await waitFor(() => expect(tab("Я")).toBeSelected());
    expect(tab("Я")).toBeDisabled();
    expect(tab("Бот")).toBeDisabled();
    expect(screen.getByText(BOT_SILENT)).toBeTruthy();
    expect(mockPatch).toHaveBeenCalledWith("/conversations/{id}", {
      params: { path: { id: "chat-1" } },
      body: { humanMode: true },
    });

    await act(async () => answerPatch());

    await waitFor(() => expect(tab("Я")).toBeEnabled());
    expect(tab("Я")).toBeSelected();
  });

  it("returns to the old side on failure and drops the error after a successful retry", async () => {
    mockPatch.mockResolvedValue(failure());
    const user = userEvent.setup();
    await renderLoaded();

    await user.press(tab("Я"));

    expect(await screen.findByText(MODE_FAILED)).toBeTruthy();
    expect(tab("Бот")).toBeSelected();
    expect(screen.queryByText(BOT_SILENT)).toBeNull();

    withChat({ humanMode: true });
    mockPatch.mockResolvedValue(ok({ ...chat, humanMode: true }));
    await user.press(tab("Я"));

    await waitFor(() => expect(screen.queryByText(MODE_FAILED)).toBeNull());
    expect(tab("Я")).toBeSelected();
  });

  it("drops the error when a refresh brings the requested side", async () => {
    mockPatch.mockResolvedValue(failure());
    const user = userEvent.setup();
    await renderLoaded();
    await user.press(tab("Я"));
    await screen.findByText(MODE_FAILED);

    withChat({ humanMode: true });
    await refresh();

    await waitFor(() => expect(screen.queryByText(MODE_FAILED)).toBeNull());
    expect(tab("Я")).toBeSelected();
  });
});
