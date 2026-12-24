// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

import { sections } from "@/sections";

const staff = vi.hoisted((): { role: "admin" | "master" } => ({ role: "admin" }));

vi.mock("@/lib/auth/roleContext", () => ({ useStaffRole: () => staff.role }));

const overview = sections.find((s) => s.id === "overview");
if (!overview) throw new Error("overview section is missing");
const schedule = sections.find((s) => s.id === "schedule");
if (!schedule) throw new Error("schedule section is missing");
const clients = sections.find((s) => s.id === "clients");
if (!clients) throw new Error("clients section is missing");

const settings = sections.find((s) => s.id === "settings");
if (!settings) throw new Error("settings section is missing");

const conversations = sections.find((s) => s.id === "conversations");
if (!conversations) throw new Error("conversations section is missing");

const system = sections.find((s) => s.id === "system");
if (!system) throw new Error("system section is missing");

beforeEach(() => {
  staff.role = "admin";
  vi.resetModules();
});

afterEach(() => {
  cleanup();
  vi.doUnmock("./overview/OverviewPage");
  vi.doUnmock("./schedule/SchedulePage");
  vi.doUnmock("./clients/ClientsPage");
  vi.doUnmock("./settings/SettingsPage");
  vi.doUnmock("./conversations/ConversationsPage");
  vi.doUnmock("./system/SystemPage");
  vi.restoreAllMocks();
});

describe("SectionPage", () => {
  it("shows the skeleton first and then the loaded page", async () => {
    vi.doMock("./schedule/SchedulePage", () => ({ SchedulePage: () => <h1>Schedule page stub</h1> }));
    const { SectionPage } = await import("./SectionPage");
    const { container } = render(<SectionPage section={schedule} />);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(await screen.findByRole("heading", { name: "Schedule page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("shows a Russian message with a reload button when the page chunk fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.doMock("./schedule/SchedulePage", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={schedule} />);
    expect(await screen.findByText("Не удалось открыть раздел")).not.toBeNull();
    expect(screen.getByText("Проверьте связь и обновите страницу.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Обновить страницу" })).not.toBeNull();
  });

  it("раздел clients грузит страницу клиентов", async () => {
    vi.doMock("./clients/ClientsPage", () => ({ ClientsPage: () => <h1>Clients page stub</h1> }));
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={clients} />);
    expect(await screen.findByRole("heading", { name: "Clients page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("раздел settings грузит страницу настроек", async () => {
    vi.doMock("./settings/SettingsPage", () => ({ SettingsPage: () => <h1>Settings page stub</h1> }));
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={settings} />);
    expect(await screen.findByRole("heading", { name: "Settings page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("раздел conversations грузит страницу диалогов", async () => {
    vi.doMock("./conversations/ConversationsPage", () => ({
      ConversationsPage: () => <h1>Conversations page stub</h1>,
    }));
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={conversations} />);
    expect(await screen.findByRole("heading", { name: "Conversations page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("раздел overview грузит страницу обзора", async () => {
    vi.doMock("./overview/OverviewPage", () => ({ OverviewPage: () => <h1>Overview page stub</h1> }));
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={overview} />);
    expect(await screen.findByRole("heading", { name: "Overview page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("раздел system грузит страницу системы для администратора", async () => {
    vi.doMock("./system/SystemPage", () => ({ SystemPage: () => <h1>System page stub</h1> }));
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={system} />);
    expect(await screen.findByRole("heading", { name: "System page stub" })).not.toBeNull();
    expect(screen.queryByText("Раздел появится позже")).toBeNull();
  });

  it("раздел system не открывается мастеру и не загружает страницу", async () => {
    staff.role = "master";
    const load = vi.fn(() => ({ SystemPage: () => <h1>System page stub</h1> }));
    vi.doMock("./system/SystemPage", load);
    const { SectionPage } = await import("./SectionPage");
    render(<SectionPage section={system} />);
    expect(screen.getByText("Раздел только для администратора")).not.toBeNull();
    await act(() => vi.dynamicImportSettled());
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "System page stub" })).toBeNull();
  });
});
