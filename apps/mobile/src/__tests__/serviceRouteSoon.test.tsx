import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { cleanup, render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ServiceScreen from "@/app/services/[id]";
import { EDIT_SERVICE_SOON_TEXT, NEW_SERVICE_SOON_TEXT } from "@/lib/data/servicesList";

const mockBack = jest.fn();
let mockParams: { id?: string } = {};

jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack, replace: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <ServiceScreen />
    </SafeAreaProvider>,
  );
}

describe("temporary service screen", () => {
  beforeEach(() => {
    mockBack.mockClear();
  });
  afterEach(cleanup);

  it("says a service can be added soon for the new route", async () => {
    mockParams = { id: "new" };
    await renderScreen();
    expect(screen.getByText("Новая услуга")).toBeTruthy();
    expect(screen.getByText(NEW_SERVICE_SOON_TEXT)).toBeTruthy();
  });

  it("says a service can be edited soon for an existing id", async () => {
    mockParams = { id: "s1" };
    await renderScreen();
    expect(screen.getByText("Услуга")).toBeTruthy();
    expect(screen.getByText(EDIT_SERVICE_SOON_TEXT)).toBeTruthy();
  });

  it("goes back", async () => {
    mockParams = { id: "s1" };
    await renderScreen();
    await userEvent.press(screen.getByLabelText("Назад"));
    expect(mockBack).toHaveBeenCalled();
  });
});
