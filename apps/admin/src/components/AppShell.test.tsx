// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApi, unwrap } from "@/lib/api/client";
import { AuthContext, type AuthState } from "@/lib/auth/authContext";
import { RoleContext } from "@/lib/auth/roleContext";
import { CONVERSATIONS_REFRESH_MS } from "@/lib/data/conversations";
import { useConversationsSummary } from "@/lib/data/hooks";
import { sections } from "@/sections";

import { AppShell } from "./AppShell";

const summaryReply = vi.hoisted(() => vi.fn<(path: string) => Promise<Response>>());

vi.mock("@/lib/api", () => ({
  api: createApi({
    baseUrl: "https://api.test",
    getAccessToken: async () => "tok",
    onUnauthorized: () => {},
    fetch: (r) => summaryReply(new URL(r.url).pathname),
  }),
  unwrap,
}));

const auth: AuthState = {
  status: "signedIn",
  session: null,
  signOut: async () => true,
  reloadSession: async () => {},
};

const waitingReply = (waiting: number) => async () => Response.json({ waiting });

/** Stands for the conversations page, which reads the same summary. */
function SecondConsumer() {
  useConversationsSummary();
  return <p>Страница диалогов</p>;
}

async function renderShell(path = "/") {
  const rootRoute = createRootRoute({
    component: () => (
      <AppShell>
        <Outlet />
      </AppShell>
    ),
  });
  const routes = sections.map((section) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: section.path,
      component: section.id === "conversations" ? SecondConsumer : () => null,
    }),
  );
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <RoleContext.Provider value="admin">
          <RouterProvider router={router} />
        </RoleContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(0));
}

const sidebar = () => screen.getByRole("complementary");
const topBar = () => screen.getByRole("banner");
const phoneMenu = () => {
  const menu = document.getElementById("phone-menu");
  if (!menu) throw new Error("no phone menu");
  return menu;
};
const dialogsLink = (area: HTMLElement) => within(area).getByRole("link", { name: /Диалоги/ });
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Меню" }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", () => {});
  summaryReply.mockReset();
  summaryReply.mockImplementation(waitingReply(2));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("waiting count in the menu", () => {
  it("stands next to «Диалоги» in the sidebar only", async () => {
    await renderShell();

    const link = within(sidebar()).getByRole("link", { name: /Нужна помощь: 2/ });
    expect(link).toBe(dialogsLink(sidebar()));
    expect(within(link).getByText("2").getAttribute("aria-hidden")).toBe("true");
    const others = within(sidebar())
      .getAllByRole("link")
      .filter((other) => other !== link);
    expect(others.length).toBeGreaterThan(0);
    for (const other of others) {
      expect(other.textContent).not.toMatch(/2|Нужна помощь/);
    }
  });

  it("stands in the phone top bar, not in the opened menu", async () => {
    await renderShell();

    expect(within(topBar()).getByText("Нужна помощь: 2")).toBeTruthy();
    openMenu();
    expect(dialogsLink(phoneMenu())).toBeTruthy();
    expect(within(phoneMenu()).queryByText(/Нужна помощь/)).toBeNull();
    expect(within(topBar()).getByText("2")).toBeTruthy();
  });

  it.each<[string, () => Promise<Response>]>([
    ["nobody waits", waitingReply(0)],
    ["loading", () => new Promise<Response>(() => {})],
    ["error", async () => Response.json({ title: "error" }, { status: 500 })],
  ])("is absent when %s", async (_name, reply) => {
    summaryReply.mockImplementation(reply);
    await renderShell();

    expect(screen.queryByText(/Нужна помощь/)).toBeNull();
    expect(dialogsLink(sidebar()).textContent).toBe("Диалоги");
    openMenu();
    expect(dialogsLink(phoneMenu()).textContent).toBe("Диалоги");
  });

  it("disappears when a refresh fails", async () => {
    await renderShell();
    summaryReply.mockImplementation(async () => Response.json({ title: "error" }, { status: 500 }));

    // A second past the interval: the first answer may land a few ticks after the render.
    await act(() => vi.advanceTimersByTimeAsync(CONVERSATIONS_REFRESH_MS + 1_000));

    expect(screen.queryByText(/Нужна помощь/)).toBeNull();
  });

  it("keeps the current page mark on the conversations section", async () => {
    await renderShell("/conversations");

    expect(dialogsLink(sidebar()).getAttribute("aria-current")).toBe("page");
    expect(within(sidebar()).getByText("Нужна помощь: 2")).toBeTruthy();
  });

  it("shares one request per refresh with the page", async () => {
    await renderShell();
    await act(() => vi.advanceTimersByTimeAsync(CONVERSATIONS_REFRESH_MS / 3));
    fireEvent.click(dialogsLink(sidebar()));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("Страница диалогов")).toBeTruthy();
    summaryReply.mockClear();

    await act(() => vi.advanceTimersByTimeAsync(CONVERSATIONS_REFRESH_MS));

    expect(summaryReply.mock.calls).toEqual([["/conversations/summary"]]);
  });
});
