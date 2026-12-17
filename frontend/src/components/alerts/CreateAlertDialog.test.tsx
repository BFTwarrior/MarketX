import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "@/store/alertModel";
import { AlertFormDialog, CreateAlertDialog } from "./CreateAlertDialog";

const actions = vi.hoisted(() => ({
  createAlert: vi.fn((input: { symbol: string }) => ({ id: "created", ...input })),
  updateAlert: vi.fn(),
  deleteAlert: vi.fn(),
}));

vi.mock("jotai", () => ({
  useAtomValue: (atom: string) => ({
    symbol: "BINANCE:BTCUSDT",
    theme: "light",
    timeframe: "1m",
    quote: undefined,
    candles: [],
  })[atom],
}));
vi.mock("@/store/authStore", () => ({ backendSessionAtom: "backend" }));
vi.mock("@/store/chartStore", () => ({ symbolAtom: "symbol" }));
vi.mock("@/store/uiStore", () => ({ themeAtom: "theme" }));
vi.mock("@/store/marketDataStore", () => ({
  marketCandleSeriesAtom: () => "candles",
  marketQuoteAtom: () => "quote",
  selectedTimeframeAtom: "timeframe",
}));
vi.mock("@/store/marketSymbolStore", () => ({
  useMarketSymbols: () => [{ id: "BINANCE:BTCUSDT" }, { id: "BINANCE:ETHUSDT" }],
}));
vi.mock("@/store/alertStore", () => ({
  useAlertStore: (select: (store: typeof actions) => unknown) => select(actions),
}));
vi.mock("@/services/market-data/symbols", () => ({
  getMarketSymbol: () => ({ pricePrecision: 2 }),
}));
vi.mock("@/services/market-data/symbolAliases", () => ({
  symbolAliasCandidates: (symbol: string) => [symbol],
}));
vi.mock("@/hooks/useI18n", () => ({
  useI18n: () => ({ language: "en", locale: "en-US" }),
}));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("create alert dialog", () => {
  it("cancels without creating an alert", () => {
    const onClose = vi.fn();
    render(<CreateAlertDialog open initialPrice={123} onClose={onClose} />);

    expect((screen.getByTestId("alert-popout") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(actions.createAlert).not.toHaveBeenCalled();
  });

  it("creates alerts for the condition rows after the form split", () => {
    const onClose = vi.fn();
    render(<CreateAlertDialog open initialPrice={123} onClose={onClose} />);

    fireEvent.click(screen.getByTestId("alert-add-condition"));
    expect(screen.getAllByTestId("alert-condition-row")).toHaveLength(2);
    fireEvent.change(screen.getByTestId("alert-price-input-1"), { target: { value: "456" } });
    fireEvent.click(screen.getByTestId("alert-submit"));

    expect(actions.createAlert).toHaveBeenCalledTimes(2);
    expect(actions.createAlert.mock.calls[0][0]).toMatchObject({ symbol: "BINANCE:BTCUSDT", price: 123 });
    expect(actions.createAlert.mock.calls[1][0]).toMatchObject({ symbol: "BINANCE:BTCUSDT", price: 456 });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("updates an existing alert with the edited condition", () => {
    const onClose = vi.fn();
    const alert: Alert = {
      id: "existing",
      symbol: "BINANCE:BTCUSDT",
      condition: "above",
      price: 123,
      status: "active",
      enabled: true,
      locked: false,
      createdAt: 1,
      updatedAt: 1,
      armingRevision: 1,
      recurring: false,
      expiryKind: "never",
      expiresAt: null,
      message: "Custom message",
      messageCustom: true,
      channels: ["popup"],
      notificationSchedule: { mode: "24/7" },
      toast: true,
      sound: false,
      email: false,
      emailPlain: false,
      webhook: false,
      browser: false,
      push: false,
      telegram: false,
      discord: false,
    };
    render(<AlertFormDialog open mode="edit" alert={alert} onClose={onClose} />);

    expect((screen.getByTestId("alert-symbol-select") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("alert-add-condition") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("alert-price-input"), { target: { value: "140" } });
    fireEvent.click(screen.getByTestId("alert-submit"));

    expect(actions.updateAlert).toHaveBeenCalledWith("existing", expect.objectContaining({
      condition: "above",
      price: 140,
      message: "Custom message",
      channels: ["popup"],
    }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("resets condition rows when the symbol changes", () => {
    const onClose = vi.fn();
    render(<CreateAlertDialog open initialPrice={123} onClose={onClose} />);

    fireEvent.click(screen.getByTestId("alert-add-condition"));
    fireEvent.change(screen.getByTestId("alert-symbol-select"), {
      target: { value: "BINANCE:ETHUSDT" },
    });
    expect(screen.getAllByTestId("alert-condition-row")).toHaveLength(1);
    expect((screen.getByTestId("alert-price-input") as HTMLInputElement).value).toBe("");
    expect(actions.createAlert).not.toHaveBeenCalled();
  });
});

it("exposes only local delivery actions in a session without a backend", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  render(<CreateAlertDialog open initialPrice={123} onClose={vi.fn()} />);
  fireEvent.click(screen.getByTestId("alert-notifications-trigger"));
  for (const name of ["App", "Sound", "Popup"]) {
    expect((screen.getByRole("checkbox", { name }) as HTMLInputElement).disabled).toBe(false);
  }
  for (const name of ["Email", "Plain-text email", "Webhook", "Push", "Telegram", "Discord"]) {
    const input = screen.getByRole("checkbox", { name }) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    input.click();
    expect(input.checked).toBe(false);
  }
});
