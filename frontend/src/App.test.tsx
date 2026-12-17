import { act, StrictMode } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { alertsAtom, createAlertAtom, historyAtom, triggeredAlertsAtom } from "./store/alertStore";
import { backendSessionAtom, workspaceReadyAtom } from "./store/authStore";
import { candlesAtom, symbolAtom } from "./store/chartStore";
import { getMarketDataState } from "./store/marketDataStore";
import { marketSymbolsAtom } from "./store/marketSymbolStore";
import { BINANCE_BTCUSDT_PREVIEW, replaceMarketSymbols } from "./services/market-data/symbols";
import { getTradeState } from "./store/tradeStore";

// jsdom lacks the chart canvas. Keep the actual shell, hydration and runtime owners.
vi.mock("./components/chart/ChartLayoutWorkspace", () => ({ ChartLayoutWorkspace: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const store = getDefaultStore();
const symbol = BINANCE_BTCUSDT_PREVIEW.id;
const mount = () => render(<StrictMode><App /></StrictMode>);
const tick = (last: number) => act(() => getMarketDataState().updateQuote({
  symbol, last, timestamp: Date.now(), change: 0, changePct: 0, volume: 10,
}));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  store.set(backendSessionAtom, false);
  replaceMarketSymbols([BINANCE_BTCUSDT_PREVIEW]);
  store.set(marketSymbolsAtom, [BINANCE_BTCUSDT_PREVIEW]);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("theme-light", "theme-dark");
});

it("restores an alert in the light terminal, fires once on a live crossing and survives another reload", async () => {
  store.set(createAlertAtom, { symbol, condition: "crossUp", price: 101, channels: ["popup"] });
  store.set(alertsAtom, []);
  const view = mount();
  expect(view.container.querySelector("[data-platform=desktop]")).not.toBeNull();
  expect(document.documentElement.classList.contains("theme-light")).toBe(true);
  expect(store.get(workspaceReadyAtom)).toBe(true);
  expect(store.get(alertsAtom)).toHaveLength(1);
  tick(99);
  tick(102);
  await waitFor(() => expect(store.get(triggeredAlertsAtom)).toHaveLength(1));
  view.unmount();
  expect(store.get(workspaceReadyAtom)).toBe(false);
  store.set(triggeredAlertsAtom, []);
  store.set(historyAtom, []);
  mount();
  tick(99);
  tick(102);
  expect(store.get(alertsAtom)).toHaveLength(0);
  expect(store.get(triggeredAlertsAtom)).toHaveLength(1);
  expect(store.get(historyAtom)).toHaveLength(1);
});

it("drives the simulator from the chart and invalidates its stale mark on symbol change", () => {
  mount();
  act(() => {
    store.set(symbolAtom, symbol);
    store.set(candlesAtom, [{ time: 120, open: 101, high: 102, low: 99, close: 100, volume: 10 }]);
  });
  expect(getTradeState()).toMatchObject({ symbol, price: 100, time: 120 });
  act(() => {
    store.set(symbolAtom, "GATE:BTC_USDT");
    store.set(candlesAtom, []);
  });
  expect(getTradeState().price).toBe(0);
});
