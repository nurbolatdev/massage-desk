import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { DeviceEventEmitter, Keyboard } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ChatScreen from "@/app/chat/[id]";
import type { Conversation } from "@/lib/data/conversations";
import type { Message } from "@/lib/data/messages";
import { queryKeys } from "@/lib/data/queryKeys";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPatch = jest.fn<Call>();
const mockPost = jest.fn<Call>();
// Friday noon in Almaty.
const mockNow = new Date("2026-09-18T12:00:00+05:00");

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "chat-1" }),
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/time/useNow", () => ({ useNow: () => mockNow }));
jest.mock("@/lib/contact", () => ({ callPhone: jest.fn() }));
jest.mock("@/lib/api", () => ({
  api: {
    GET: (path: string, init?: unknown) => mockGet(path, init),
    PATCH: (path: string, init?: unknown) => mockPatch(path, init),
    POST: (path: string, init?: unknown) => mockPost(path, init),
  },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

const OFFLINE = "Ответить можно, когда телефон подключится к интернету.";
const FAILED = "Сообщение не отправлено. Попробуйте ещё раз.";
const NOT_SENT = "Сообщение не отправлено.";
const UNKNOWN =
  "Неизвестно, дошло ли сообщение. Клиент мог его получить, даже если в переписке его нет. Подождите немного или позвоните.";
const QUESTION = "Отправить ещё раз?";
const YES = "Да, отправить";
const NO = "Нет, не отправлять";
const WINDOW_EXPLAINED = /WhatsApp разрешает отправить только/;
const QUICK = "Да, приходите";
const BOT_SILENT = "Бот молчит. Отвечаете вы.";
const OPEN_UNTIL = "2026-09-19T09:00:00+05:00";
const CLOSED_SINCE = "2026-09-17T09:00:00+05:00";

const chat: Conversation = {
  id: "chat-1",
  clientId: "client-1",
  clientName: "Гульнара Тлеуова",
  clientPhone: "+77051184021",
  humanMode: true,
  waiting: false,
  windowClosesAt: OPEN_UNTIL,
};

const greeting: Message = { id: "m1", at: "2026-09-18T09:13:00+05:00", author: "client", text: "Здравствуйте!" };

// What the server knows; a successful POST changes it, as the real one does.
let stored: Conversation;
let history: Message[];
let botEnabled: boolean;

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}

function failure(status: number, code = "INTERNAL") {
  return { error: { code }, response: new Response(null, { status }) };
}

const pending = () => new Promise<never>(() => undefined);

const sentText = (init: unknown) => (init as { body: { text: string } }).body.text;

function accept(_: string, init: unknown) {
  const saved: Message = {
    id: `sent-${history.length}`,
    at: "2026-09-18T12:00:00+05:00",
    author: "master",
    text: sentText(init),
  };
  history = [saved, ...history];
  stored = { ...stored, humanMode: true };
  return Promise.resolve(ok(saved));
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
        <ChatScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

async function renderLoaded() {
  await renderScreen();
  await screen.findByText("Здравствуйте!");
}

const refresh = () => act(async () => queryClient.refetchQueries({ queryKey: queryKeys.conversations.all }));
const goOffline = () => act(async () => onlineManager.setOnline(false));
const keyboard = (event: "keyboardDidShow" | "keyboardDidHide") =>
  act(async () => {
    DeviceEventEmitter.emit(event, {});
  });

const field = () => screen.getByLabelText("Сообщение");
const type = (text: string) => fireEvent.changeText(field(), text);
const button = (name: string) => screen.getByRole("button", { name });
const tab = (name: "Бот" | "Я") => screen.getByRole("tab", { name });
const posted = () => mockPost.mock.calls.map(([, init]) => sentText(init));

beforeEach(() => {
  onlineManager.setOnline(true);
  stored = chat;
  history = [greeting];
  botEnabled = true;
  mockPatch.mockReset();
  mockPost.mockReset().mockImplementation(accept);
  mockGet.mockReset().mockImplementation(async (path) => {
    if (path === "/settings") return ok({ timeZone: "Asia/Almaty", botEnabled, address: null });
    if (path === "/conversations/{id}") return ok(stored);
    if (path === "/clients/{id}/stats") return ok({ nextAppointmentAt: null });
    if (path === "/conversations/{id}/messages") return ok(history);
    throw new Error(`unexpected GET ${path}`);
  });
});

afterEach(async () => {
  await cleanup();
  // `Keyboard` remembers the last event for the whole file.
  DeviceEventEmitter.emit("keyboardDidHide", {});
  jest.restoreAllMocks();
  onlineManager.setOnline(true);
  queryClient.clear();
});

describe("chat screen: reply", () => {
  it("sends the typed text once, shows it and clears the field", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await type("Добрый день");
    await user.press(button("Отправить"));

    expect(await screen.findByLabelText(/^Вы, .*: Добрый день$/)).toBeTruthy();
    expect(field().props.value).toBe("");
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(
      "/conversations/{id}/messages",
      expect.objectContaining({ params: { path: { id: "chat-1" } }, body: { text: "Добрый день" } }),
    );
  });

  it("sends a quick reply while the bot answers, takes the chat and keeps the typed text", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await type("Черновик");
    stored = { ...chat, humanMode: false };
    await refresh();
    await waitFor(() => expect(tab("Бот")).toBeSelected());
    expect(field().props.editable).toBe(false);

    await user.press(button(QUICK));

    await waitFor(() => expect(tab("Я")).toBeSelected());
    expect(posted()).toEqual([QUICK]);
    expect(field().props.value).toBe("Черновик");
    expect(field().props.editable).toBe(true);
  });

  it("lets the master type when the bot is switched off", async () => {
    stored = { ...chat, humanMode: false };
    botEnabled = false;
    await renderLoaded();

    expect(field().props.editable).toBe(true);
  });

  it("locks the switch while a reply is on its way", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockPost.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    await renderLoaded();

    await type("Добрый день");
    await user.press(button("Отправить"));

    expect(await screen.findByRole("button", { name: "Отправляется" })).toBeDisabled();
    expect(tab("Бот")).toBeDisabled();
    expect(tab("Я")).toBeDisabled();

    // Lets the request finish, so that its timeout does not outlive the test.
    await act(async () => answer(failure(400)));
  });

  it("locks the panel while the switch is on its way", async () => {
    mockPatch.mockImplementation(pending);
    const user = userEvent.setup();
    await renderLoaded();
    await type("Добрый день");

    await user.press(tab("Бот"));

    await waitFor(() => expect(button("Отправить")).toBeDisabled());
    expect(button(QUICK)).toBeDisabled();
  });

  it("keeps the text of a refused reply and repeats it without a question", async () => {
    mockPost.mockResolvedValueOnce(failure(400));
    const user = userEvent.setup();
    await renderLoaded();

    await type("Добрый день");
    await user.press(button("Отправить"));
    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(field().props.value).toBe("Добрый день");

    await user.press(button("Отправить"));

    await waitFor(() => expect(field().props.value).toBe(""));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(posted()).toEqual(["Добрый день", "Добрый день"]);
  });

  it("asks before repeating a reply that may have arrived", async () => {
    mockPost.mockResolvedValueOnce(failure(502));
    const user = userEvent.setup();
    await renderLoaded();

    await type("Добрый день");
    await user.press(button("Отправить"));
    expect(await screen.findByText(UNKNOWN)).toBeTruthy();
    expect(field().props.value).toBe("Добрый день");

    await user.press(button("Отправить"));
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(screen.getByText("Неизвестно, дошло ли прошлое сообщение. Клиент может получить его дважды.")).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);

    await user.press(screen.getByText(NO));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(field().props.value).toBe("Добрый день");
    expect(mockPost).toHaveBeenCalledTimes(1);

    await user.press(button("Отправить"));
    await user.press(button(YES));

    await waitFor(() => expect(field().props.value).toBe(""));
    expect(posted()).toEqual(["Добрый день", "Добрый день"]);
  });

  it("does not repeat from an open question without internet", async () => {
    mockPost.mockResolvedValueOnce(failure(502));
    const user = userEvent.setup();
    await renderLoaded();
    await type("Добрый день");
    await user.press(button("Отправить"));
    await screen.findByText(UNKNOWN);
    await user.press(button("Отправить"));

    await goOffline();

    expect(button(YES)).toBeDisabled();
    // In the panel and in the sheet.
    expect(screen.getAllByText(OFFLINE)).toHaveLength(2);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("asks before sending the same quick reply again", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await user.press(button(QUICK));
    await screen.findByLabelText(/^Вы, /);
    await user.press(button(QUICK));

    expect(screen.getByText("Это сообщение вы уже отправили.")).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("replaces the field when the server closes the window, until the client writes again", async () => {
    mockPost.mockResolvedValueOnce(failure(409, "REPLY_WINDOW_CLOSED"));
    const user = userEvent.setup();
    await renderLoaded();

    await type("Добрый день");
    await user.press(button("Отправить"));

    expect(await screen.findByText(NOT_SENT)).toBeTruthy();
    expect(screen.getByText(WINDOW_EXPLAINED)).toBeTruthy();
    expect(screen.queryByLabelText("Сообщение")).toBeNull();

    stored = { ...chat, windowClosesAt: "2026-09-19T11:00:00+05:00" };
    await refresh();

    await waitFor(() => expect(screen.queryByText(WINDOW_EXPLAINED)).toBeNull());
    expect(field().props.value).toBe("Добрый день");
  });

  it.each<[string, number, string]>([
    ["may have arrived", 502, UNKNOWN],
    ["was refused", 400, NOT_SENT],
  ])("says above the closed window that the reply %s", async (_, status, text) => {
    mockPost.mockResolvedValueOnce(failure(status));
    const user = userEvent.setup();
    await renderLoaded();
    await type("Добрый день");
    await user.press(button("Отправить"));
    await screen.findByText(status === 502 ? UNKNOWN : FAILED);

    stored = { ...chat, windowClosesAt: CLOSED_SINCE };
    await refresh();

    expect(await screen.findByText(WINDOW_EXPLAINED)).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  async function leaveUnknown(user: ReturnType<typeof userEvent.setup>) {
    mockPost.mockResolvedValueOnce(failure(502));
    await renderLoaded();
    await type("Добрый день");
    await user.press(button("Отправить"));
    await screen.findByText(UNKNOWN);
  }

  // While the last reply is unknown, a quick one is also confirmed first.
  async function sendQuickAnyway(user: ReturnType<typeof userEvent.setup>) {
    await user.press(button(QUICK));
    await user.press(button(YES));
  }

  it("keeps the warning after a quick reply is sent and asks about the corrected text", async () => {
    const user = userEvent.setup();
    await leaveUnknown(user);

    await sendQuickAnyway(user);
    await screen.findByLabelText(/^Вы, .*: Да, приходите$/);

    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(field().props.value).toBe("Добрый день");
    await type("Добрый день!");
    await user.press(button("Отправить"));
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  it("words a refused quick reply apart from the unknown one", async () => {
    const user = userEvent.setup();
    await leaveUnknown(user);
    mockPost.mockResolvedValueOnce(failure(400));

    await sendQuickAnyway(user);

    expect(await screen.findByText("Быстрый ответ не отправлен. Попробуйте ещё раз.")).toBeTruthy();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it("keeps the warning above the window closed by a quick reply", async () => {
    const user = userEvent.setup();
    await leaveUnknown(user);
    mockPost.mockResolvedValueOnce(failure(409, "REPLY_WINDOW_CLOSED"));

    await sendQuickAnyway(user);

    expect(await screen.findByText(WINDOW_EXPLAINED)).toBeTruthy();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.getByText("Быстрый ответ не отправлен.")).toBeTruthy();
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  async function repeatRefused(status: number, code?: string) {
    mockPost.mockResolvedValueOnce(failure(502)).mockResolvedValueOnce(failure(status, code));
    const user = userEvent.setup();
    await renderLoaded();
    await type("Добрый день");
    await user.press(button("Отправить"));
    await screen.findByText(UNKNOWN);
    await user.press(button("Отправить"));
    await user.press(button(YES));
    return user;
  }

  it("asks about a corrected text after a repeat of the unknown reply is refused", async () => {
    const user = await repeatRefused(400);

    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();

    await type("Добрый вечер");
    await user.press(button("Отправить"));

    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(posted()).toEqual(["Добрый день", "Добрый день"]);
  });

  it("keeps the unknown text above the closed window after the repeat is refused", async () => {
    await repeatRefused(409, "REPLY_WINDOW_CLOSED");

    expect(await screen.findByText(WINDOW_EXPLAINED)).toBeTruthy();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.getByText(NOT_SENT)).toBeTruthy();
  });

  it.each<[string, () => void, string | RegExp]>([
    [
      "the window closes",
      () => {
        stored = { ...chat, windowClosesAt: CLOSED_SINCE };
      },
      WINDOW_EXPLAINED,
    ],
    [
      "the chat is gone",
      () => {
        const get = mockGet.getMockImplementation() as Call;
        mockGet.mockImplementation(async (path, init) =>
          path === "/conversations/{id}" ? failure(404, "CONVERSATION_NOT_FOUND") : get(path, init),
        );
      },
      "Чат не найден",
    ],
  ])("drops the open question when %s", async (_, arrange, shown) => {
    const user = userEvent.setup();
    await leaveUnknown(user);
    await user.press(button("Отправить"));
    expect(screen.getByText(QUESTION)).toBeTruthy();
    const get = mockGet.getMockImplementation() as Call;

    arrange();
    await refresh();

    expect(await screen.findByText(shown)).toBeTruthy();
    expect(screen.queryByText(QUESTION)).toBeNull();

    stored = chat;
    mockGet.mockImplementation(get);
    await refresh();

    await waitFor(() => expect(field()).toBeTruthy());
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it("cannot send offline", async () => {
    await renderLoaded();
    await type("Добрый день");

    await goOffline();

    expect(screen.getByText(OFFLINE)).toBeTruthy();
    expect(button("Отправить")).toBeDisabled();
    expect(button(QUICK)).toBeDisabled();
  });

  it.each<[string, () => Promise<void>, string]>([
    [
      "the chat is loading",
      async () => {
        mockGet.mockImplementation(pending);
      },
      "Загрузка",
    ],
    [
      "the load failed",
      async () => {
        mockGet.mockResolvedValue(failure(500));
      },
      "Не получилось загрузить переписку. Попробуйте ещё раз.",
    ],
    [
      "the chat is not found",
      async () => {
        mockGet.mockResolvedValue(failure(404, "CONVERSATION_NOT_FOUND"));
      },
      "Чат не найден",
    ],
    [
      "there is no saved data offline",
      async () => {
        onlineManager.setOnline(false);
      },
      "Переписка появится, когда телефон подключится к интернету.",
    ],
  ])("offers no reply while %s", async (_, arrange, shown) => {
    await arrange();
    await renderScreen();

    expect(
      shown === "Загрузка" ? screen.getByRole("progressbar", { name: shown }) : await screen.findByText(shown),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Сообщение")).toBeNull();
    expect(screen.queryByRole("button", { name: QUICK })).toBeNull();
  });

  it("offers a reply in a chat without messages", async () => {
    history = [];
    await renderScreen();

    expect(await screen.findByText("Сообщений пока нет")).toBeTruthy();
    expect(field()).toBeTruthy();
    expect(button(QUICK)).toBeEnabled();
  });

  it("gives the room of the quick replies and the plate to the keyboard and back", async () => {
    await renderLoaded();
    await type("Добрый день");
    expect(screen.getByText(BOT_SILENT)).toBeTruthy();

    await keyboard("keyboardDidShow");

    expect(screen.queryByRole("button", { name: QUICK })).toBeNull();
    expect(screen.queryByText(BOT_SILENT)).toBeNull();
    expect(field()).toBeTruthy();
    expect(button("Отправить")).toBeEnabled();
    expect(tab("Бот")).toBeEnabled();
    expect(button("Позвонить")).toBeEnabled();

    await keyboard("keyboardDidHide");

    expect(button(QUICK)).toBeEnabled();
    expect(screen.getByText(BOT_SILENT)).toBeTruthy();
    expect(field().props.value).toBe("Добрый день");
  });

  it("closes the keyboard on sending", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const user = userEvent.setup();
    await renderLoaded();
    await type("Добрый день");

    await user.press(button("Отправить"));

    expect(dismiss).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(field().props.value).toBe(""));
  });

  it("closes the keyboard on switching who answers", async () => {
    mockPatch.mockImplementation(pending);
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const user = userEvent.setup();
    await renderLoaded();

    await user.press(tab("Бот"));

    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
