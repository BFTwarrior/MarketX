import { quotesAtom } from "@/store/marketDataStore";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, describe, expect, it } from "vitest";
import {
  candlesAtom,
  crosshairAtom,
  resolvedChartTimeZoneAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { DataWindowPanel } from "./DataWindowPanel";

afterEach(cleanup);

describe("DataWindowPanel", () => {
  it("shows the crosshair bar, localized instrument details, OHLC change, and compact volume", () => {
    const previous = {
      time: Date.UTC(2026, 11, 11) / 1000,
      open: 98,
      high: 102,
      low: 97,
      close: 100,
      volume: 9000,
    };
    const hovered = {
      time: Date.UTC(2026, 11, 12) / 1000,
      open: 101,
      high: 112,
      low: 99,
      close: 108,
      volume: 12500,
    };
    const latest = {
      time: Date.UTC(2026, 11, 13) / 1000,
      open: 108,
      high: 114,
      low: 105,
      close: 111,
      volume: 15000,
    };
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(candlesAtom, [previous, hovered, latest]);
    store.set(crosshairAtom, { time: hovered.time, candle: hovered });
    store.set(resolvedChartTimeZoneAtom, "UTC");

    render(
      <Provider store={store}>
        <DataWindowPanel />
      </Provider>,
    );

    expect(document.querySelector("[data-data-window-date]")?.textContent).toBe("周六 2026-12-12");
    expect(screen.getByText("BTCUSDT · 1天 · Binance")).toBeTruthy();
    expect(screen.getByText("开盘价")).toBeTruthy();
    expect(screen.getByText("最高")).toBeTruthy();
    expect(screen.getByText("最低")).toBeTruthy();
    expect(screen.getByText("收盘价")).toBeTruthy();
    expect(screen.getByText("涨跌")).toBeTruthy();
    expect(screen.getByText("成交量")).toBeTruthy();
    expect(screen.getByText("12.50K")).toBeTruthy();
    expect(screen.getByText("8.00 (8.00%)")).toBeTruthy();
  });

  it("resolves crosshair time against candles and formats the date in the chart timezone", () => {
    const first = { time: Date.UTC(2026, 11, 12, 1) / 1000, open: 10, high: 12, low: 9, close: 11, volume: 100 };
    const last = { time: first.time + 86400, open: 11, high: 13, low: 10, close: 12, volume: 200 };
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(candlesAtom, [first, last]);
    store.set(crosshairAtom, { time: first.time, candle: null });
    store.set(resolvedChartTimeZoneAtom, "America/New_York");

    render(<Provider store={store}><DataWindowPanel /></Provider>);

    expect(document.querySelector("[data-data-window-date]")?.textContent).toBe("周五 2026-12-11");
    expect(screen.getByText("10.00")).toBeTruthy();

    act(() => store.set(crosshairAtom, { time: first.time - 86400, candle: null }));
    expect(document.querySelector("[data-data-window-date]")?.textContent).toBe("—");
    expect(screen.queryByText("10.00")).toBeNull();
  });

  it("does not invent change when the previous candle is unavailable", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(candlesAtom, [{ time: 10, open: 100, high: 105, low: 95, close: 103, volume: 50 }]);
    render(<Provider store={store}><DataWindowPanel /></Provider>);
    expect(screen.queryByText("3.00 (3.00%)")).toBeNull();
    expect(screen.getByText("涨跌").parentElement?.textContent).toContain("—");
  });

  it("hides and restores the data group from its 22-pixel control", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(candlesAtom, [{
      time: Date.UTC(2026, 11, 12) / 1000,
      open: 101,
      high: 112,
      low: 99,
      close: 108,
      volume: 12500,
    }]);
    store.set(resolvedChartTimeZoneAtom, "UTC");

    render(
      <Provider store={store}>
        <DataWindowPanel />
      </Provider>,
    );

    const toggle = screen.getByRole("button", { name: "隐藏" });
    expect(toggle.classList.contains("h-[22px]")).toBe(true);
    expect(toggle.classList.contains("w-[22px]")).toBe(true);
    fireEvent.click(toggle);
    expect(screen.queryByText("开盘价")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "显示" }));
    expect(screen.getByText("开盘价")).toBeTruthy();
  });

  it("keeps quote change independent from the hovered minute", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "NASDAQ:AAPL");
    store.set(timeframeAtom, "1m");
    store.set(resolvedChartTimeZoneAtom, "Asia/Hong_Kong");
    const time = Date.UTC(2026, 11, 12, 1, 5) / 1000;
    const bar = { time, open: 10, high: 12, low: 9, close: 11, volume: 100 };
    store.set(candlesAtom, [bar, { ...bar, time: time + 60, close: 12 }]);
    store.set(quotesAtom, { "NASDAQ:AAPL": {
      symbol: "NASDAQ:AAPL", last: 12, change: 2, changePct: 20, timestamp: time * 1000, volume: 100,
    } });
    render(<Provider store={store}><DataWindowPanel /></Provider>);
    expect(screen.getByText("09:06")).toBeTruthy();
    expect(screen.getByText("1.00 (9.09%)")).toBeTruthy();
    act(() => store.set(crosshairAtom, { time, candle: null }));
    expect(screen.getByText("09:05")).toBeTruthy();
    expect(screen.getByText("最后一天变化").parentElement?.textContent).toContain("2.00 (20.00%)");
    expect(screen.queryByText("1.00 (9.09%)")).toBeNull();
  });
});
