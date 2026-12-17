import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WatchlistSymbolSearch } from "./WatchlistSymbolSearch";

const catalog = [
  {
    id: "BINANCE:BTCUSDT",
    name: "Bitcoin / Tether · Binance Spot",
    provider: "binance" as const,
    assetClass: "crypto" as const,
    exchange: "Binance Spot",
    base: "BTC",
    quote: "USDT",
    pricePrecision: 2,
    tickSize: 0.01,
    providerSymbol: "BTCUSDT",
    streamable: true,
  },
  {
    id: "EURUSD",
    name: "Euro / US Dollar",
    provider: "mt5" as const,
    assetClass: "forex" as const,
    exchange: "MT5",
    base: "EUR",
    quote: "USD",
    pricePrecision: 5,
    tickSize: 0.00001,
    providerSymbol: "EURUSD",
    streamable: true,
  },
];

vi.mock("@/store/marketSymbolStore", () => ({
  useMarketSymbols: () => catalog,
}));

afterEach(cleanup);

it("lists available symbols, filters by the query, and reports the picked ticker", () => {
  const onAdd = vi.fn();
  render(
    <WatchlistSymbolSearch
      open
      existing={[]}
      language="en"
      onClose={() => undefined}
      onAdd={onAdd}
    />,
  );

  expect(screen.getByText("BTCUSDT")).toBeTruthy();
  expect(screen.getByText("EURUSD")).toBeTruthy();

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "euro" } });
  expect(screen.queryByText("BTCUSDT")).toBeNull();
  expect(screen.getByText("EURUSD")).toBeTruthy();

  fireEvent.click(screen.getByText("EURUSD"));
  expect(onAdd).toHaveBeenCalledWith("EURUSD");
});

it("hides symbols already on the list and closes on Escape", () => {
  const onClose = vi.fn();
  render(
    <WatchlistSymbolSearch
      open
      existing={["BINANCE:BTCUSDT"]}
      language="en"
      onClose={onClose}
      onAdd={() => undefined}
    />,
  );

  expect(screen.queryByText("BTCUSDT")).toBeNull();
  expect(screen.getByText("EURUSD")).toBeTruthy();

  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).toHaveBeenCalled();
});
