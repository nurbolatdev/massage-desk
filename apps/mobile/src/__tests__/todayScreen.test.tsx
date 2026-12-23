import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { components } from "@massage-desk/api-types";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import TodayScreen from "@/app/(tabs)/index";
import { NOTICE_MS, clearBookingNotice, getBookingNotice, noticeText, showBookingNotice } from "@/lib/data/bookingNotice";
import { WAITING_HINT, waitingTitle } from "@/lib/data/chats";
import { queryKeys } from "@/lib/data/queryKeys";
import { BOT_OFF_TITLE, EMPTY_TITLE, breakText, freeTimeText } from "@/lib/data/todayState";

type Call = (path: string, init?: unknown) => Promise<unknown>;

const mockGet = jest.fn<Call>();
const mockPush = jest.fn();
let mockFocused = true;

jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn(), push: mockPush }),
  useIsFocused: () => mockFocused,
}));

jest.mock("@/lib/time/useNow", () => ({
  useNow: () => new Date("2026-11-04T05:00:00Z"),
}));

jest.mock("@/lib/api", () => ({
  api: { GET: (path: string, init?: unknown) => mockGet(path, init) },
  unwrap: jest.requireActual<typeof import("@/lib/api/client")>("@/lib/api/client").unwrap,
  ApiError: jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors").ApiError,
}));

type Schemas = components["schemas"];

function item(id: string, name: string, start: string, end: string): Schemas["AppointmentListItem"] {
  return {
    id,
    clientId: `c-${id}`,
    clientName: name,
    clientPhone: "+998901234567",
    serviceId: "s1",
    serviceName: "Массаж спины",
    start,
    end,
    status: "confirmed",
    source: "bot",
  };
}

function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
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
        <TodayScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("today screen", () => {
  beforeEach(() => {
    onlineManager.setOnline(true);
    mockGet.mockReset();
    mockPush.mockReset();
    mockFocused = true;
  });

  afterEach(async () => {
    await cleanup();
    clearBookingNotice();
    queryClient.clear();
  });

  it("does not request appointments on refresh while settings are failing", async () => {
    const { ApiError } = jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors");
    const user = userEvent.setup();
    mockGet.mockImplementation(async (path) => {
      if (path === "/settings") throw new ApiError("server", { status: 500 });
      throw new Error(`unexpected GET ${path}`);
    });
    await renderScreen();

    await user.press(await screen.findByText("Обновить"));

    await waitFor(() => expect(mockGet.mock.calls.filter(([path]) => path === "/settings")).toHaveLength(2));
    expect(mockGet.mock.calls.filter(([path]) => path === "/appointments")).toHaveLength(0);
    expect(mockGet.mock.calls.filter(([path]) => path === "/working-hours")).toHaveLength(0);
  });

  describe("booking notice", () => {
    const notice = { appointmentId: "n1", clientName: "Айгуль Сапарова", start: new Date("2026-11-05T15:00:00+05:00"), notifyClient: true };

    beforeEach(() => {
      mockGet.mockImplementation(async (path) => {
        if (path === "/settings") return ok({ timeZone: "Asia/Tashkent", botEnabled: true, address: null });
        if (path === "/appointments") return ok([]);
        if (path === "/working-hours") return ok({ blocks: [] });
        throw new Error(`unexpected GET ${path}`);
      });
    });

    it("shows the notice with an enabled cancel button", async () => {
      showBookingNotice(notice);
      await renderScreen();

      expect(await screen.findByText("Записано")).toBeOnTheScreen();
      expect(screen.getByText(noticeText(notice, "Asia/Tashkent"))).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Отменить" })).toBeEnabled();
    });

    it("shows nothing while the tab is not focused", async () => {
      mockFocused = false;
      showBookingNotice(notice);
      await renderScreen();

      expect(await screen.findByText(EMPTY_TITLE)).toBeOnTheScreen();
      expect(screen.queryByText("Записано")).toBeNull();
    });

    it("does not bring the notice back after its time ran out in a hidden tab", async () => {
      const realNow = Date.now();
      showBookingNotice(notice);
      mockFocused = false;
      const view = await renderScreen();
      expect(await screen.findByText(EMPTY_TITLE)).toBeOnTheScreen();

      const clock = jest.spyOn(Date, "now").mockReturnValue(realNow + NOTICE_MS + 1000);
      try {
        mockFocused = true;
        await act(async () => {
          view.rerender(
            <SafeAreaProvider
              initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
            >
              <QueryClientProvider client={queryClient}>
                <TodayScreen />
              </QueryClientProvider>
            </SafeAreaProvider>,
          );
        });
        expect(screen.queryByText("Записано")).toBeNull();
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
        });

        expect(getBookingNotice()).toBeNull();
        expect(screen.queryByText("Записано")).toBeNull();
      } finally {
        clock.mockRestore();
      }
    });

    it("clears the notice when booking a client", async () => {
      const user = userEvent.setup();
      showBookingNotice(notice);
      await renderScreen();

      await user.press(await screen.findByText("Записать клиента"));

      expect(getBookingNotice()).toBeNull();
      expect(mockPush).toHaveBeenCalledWith("/new-appointment");
    });
  });

  describe("working hours", () => {
    const appointments = [
      item("a1", "Айгуль Сапарова", "2026-11-04T10:30:00+05:00", "2026-11-04T11:30:00+05:00"),
      item("a2", "Ержан Бекенов", "2026-11-04T15:00:00+05:00", "2026-11-04T16:00:00+05:00"),
    ];

    function mockDay(blocks: unknown[] | "fail") {
      const { ApiError } = jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors");
      mockGet.mockImplementation(async (path) => {
        if (path === "/settings") return ok({ timeZone: "Asia/Tashkent", botEnabled: true, address: null });
        if (path === "/appointments") return ok(appointments);
        if (path === "/working-hours") {
          if (blocks === "fail") throw new ApiError("server", { status: 500 });
          return ok({ blocks });
        }
        throw new Error(`unexpected GET ${path}`);
      });
    }

    it("shows a break between two working blocks instead of free time", async () => {
      mockDay([
        { weekday: 3, start: "09:00", end: "13:00" },
        { weekday: 3, start: "14:00", end: "19:00" },
        { weekday: 4, start: "09:00", end: "18:00" },
      ]);
      await renderScreen();

      expect(await screen.findByText(breakText("14:00"))).toBeOnTheScreen();
      expect(screen.getByText(freeTimeText("13:00", 90))).toBeOnTheScreen();
      expect(screen.getByText(freeTimeText("15:00", 60))).toBeOnTheScreen();
      expect(screen.queryByText(freeTimeText("14:00", 60))).toBeNull();
    });

    it("lists the clients without gap rows or errors when working hours fail", async () => {
      mockDay("fail");
      await renderScreen();

      expect(await screen.findByText("Айгуль Сапарова")).toBeOnTheScreen();
      expect(screen.getByText("Ержан Бекенов")).toBeOnTheScreen();
      await waitFor(() => expect(queryClient.getQueryState(queryKeys.workingHours)?.status).toBe("error"));
      expect(screen.queryByText(/^Свободно/)).toBeNull();
      expect(screen.queryByText(/^Перерыв/)).toBeNull();
      expect(screen.queryByText("Не получилось обновить расписание")).toBeNull();
    });

    it("shows no gap rows on a weekday without working hours", async () => {
      mockDay([{ weekday: 4, start: "09:00", end: "18:00" }]);
      await renderScreen();

      expect(await screen.findByText("Айгуль Сапарова")).toBeOnTheScreen();
      expect(screen.getByText("Ержан Бекенов")).toBeOnTheScreen();
      await waitFor(() => expect(queryClient.getQueryState(queryKeys.workingHours)?.status).toBe("success"));
      expect(screen.queryByText(/^Свободно/)).toBeNull();
      expect(screen.queryByText(/^Перерыв/)).toBeNull();
    });
  });

  describe("waiting banner", () => {
    const visit = item("a1", "Айгуль Сапарова", "2026-11-04T10:30:00+05:00", "2026-11-04T11:30:00+05:00");

    function mockWaiting(summary: () => Promise<unknown>, { botEnabled = true, appointments = [visit] } = {}) {
      mockGet.mockImplementation(async (path) => {
        if (path === "/settings") return ok({ timeZone: "Asia/Tashkent", botEnabled, address: null });
        if (path === "/appointments") return ok(appointments);
        if (path === "/working-hours") return ok({ blocks: [] });
        if (path === "/conversations/summary") return summary();
        throw new Error(`unexpected GET ${path}`);
      });
    }

    const two = async () => ok({ waiting: 2 });
    const summaryState = () => queryClient.getQueryState(queryKeys.conversations.summary);

    it("shows how many clients wait and opens the chats", async () => {
      const user = userEvent.setup();
      mockWaiting(two);
      await renderScreen();

      expect(await screen.findByText(waitingTitle(2))).toBeOnTheScreen();
      expect(screen.getByText(WAITING_HINT)).toBeOnTheScreen();
      await user.press(screen.getByRole("button", { name: new RegExp(waitingTitle(2)) }));

      expect(mockPush).toHaveBeenCalledWith("/chats");
    });

    it("is hidden when nobody waits", async () => {
      mockWaiting(async () => ok({ waiting: 0 }));
      await renderScreen();

      expect(await screen.findByText("Айгуль Сапарова")).toBeOnTheScreen();
      await waitFor(() => expect(summaryState()?.status).toBe("success"));
      expect(screen.queryByText(WAITING_HINT)).toBeNull();
    });

    it("is hidden while the number is loading", async () => {
      mockWaiting(() => new Promise(() => {}));
      await renderScreen();

      expect(await screen.findByText("Айгуль Сапарова")).toBeOnTheScreen();
      expect(summaryState()?.status).toBe("pending");
      expect(screen.queryByText(WAITING_HINT)).toBeNull();
    });

    it("is hidden without an error text when the number fails to load", async () => {
      const { ApiError } = jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors");
      mockWaiting(async () => {
        throw new ApiError("server", { status: 500 });
      });
      await renderScreen();

      expect(await screen.findByText("Айгуль Сапарова")).toBeOnTheScreen();
      await waitFor(() => expect(summaryState()?.status).toBe("error"));
      expect(screen.queryByText(WAITING_HINT)).toBeNull();
      expect(screen.queryByText(/^Не получилось/)).toBeNull();
    });

    it("gives way to the bot off banner", async () => {
      mockWaiting(two, { botEnabled: false });
      await renderScreen();

      expect(await screen.findByText(BOT_OFF_TITLE)).toBeOnTheScreen();
      await waitFor(() => expect(summaryState()?.data).toEqual({ waiting: 2 }));
      expect(screen.queryByText(WAITING_HINT)).toBeNull();
    });

    it("gives way to the offline banner", async () => {
      mockWaiting(two);
      await renderScreen();
      expect(await screen.findByText(waitingTitle(2))).toBeOnTheScreen();

      await act(async () => {
        onlineManager.setOnline(false);
      });

      expect(await screen.findByText("Нет интернета")).toBeOnTheScreen();
      expect(screen.queryByText(WAITING_HINT)).toBeNull();
    });

    it("asks for the number again on refresh", async () => {
      const { ApiError } = jest.requireActual<typeof import("@/lib/api/errors")>("@/lib/api/errors");
      const user = userEvent.setup();
      let failing = true;
      mockGet.mockImplementation(async (path) => {
        if (failing) throw new ApiError("server", { status: 500 });
        if (path === "/settings") return ok({ timeZone: "Asia/Tashkent", botEnabled: true, address: null });
        if (path === "/appointments") return ok([visit]);
        if (path === "/working-hours") return ok({ blocks: [] });
        if (path === "/conversations/summary") return two();
        throw new Error(`unexpected GET ${path}`);
      });
      await renderScreen();
      const refresh = await screen.findByText("Обновить");
      await waitFor(() => expect(summaryState()?.status).toBe("error"));

      failing = false;
      await user.press(refresh);

      expect(await screen.findByText(waitingTitle(2))).toBeOnTheScreen();
    });

    it("is shown on an empty day", async () => {
      mockWaiting(two, { appointments: [] });
      await renderScreen();

      expect(await screen.findByText(EMPTY_TITLE)).toBeOnTheScreen();
      expect(await screen.findByText(waitingTitle(2))).toBeOnTheScreen();
    });
  });
});
