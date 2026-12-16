import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { chartStatusPreviewAtom } from "../../chartStatus";
import { quotesAtom } from "@/store/marketDataStore";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import * as replay from "@/store/replayClientStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  candlesAtom,
  crosshairAtom,
  resolvedChartTimeZoneAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { DataWindowPanel } from "./DataWindowPanel";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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
    expect(screen.getByText("高")).toBeTruthy();
    expect(screen.getByText("低")).toBeTruthy();
    expect(screen.getByText("收盘价")).toBeTruthy();
    expect(screen.getByText("涨跌")).toBeTruthy();
    expect(screen.getByText("成交量")).toBeTruthy();
    expect(screen.getByText("12.50K")).toBeTruthy();
    expect(screen.getByText("+8.00 (+8.00%)")).toBeTruthy();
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
});

describe("DataWindowPanel visibility and settings", () => {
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

  it("uses chart precision and candle colors while keeping a separate exchange-day change", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1m");
    const settings = store.get(chartSettingsAtom);
    store.set(chartStatusPreviewAtom, {
      ...settings, scales: { ...settings.scales, precision: 1 },
      symbol: { ...settings.symbol, body: { ...settings.symbol.body, up: "#ffa726", down: "#222222" } },
    });
    const bar = { time: 86400, open: 95, high: 110, low: 90, close: 98, volume: 36.752 };
    store.set(candlesAtom, [{ ...bar, time: 86340, close: 100 }, bar, { ...bar, time: 86460, close: 103 }]);
    store.set(crosshairAtom, { time: bar.time, candle: { ...bar, close: 96 } });
    render(<Provider store={store}><DataWindowPanel /></Provider>);
    expect(screen.getByText("98.0").style.color).toBe("rgb(255, 167, 38)");
    expect(screen.getByText("36.75").style.color).toBe("rgb(255, 167, 38)");
    expect(screen.getByText("−2.0 (−2.00%)").style.color).toBe("rgb(34, 34, 34)");
    expect(screen.getByText("+3.0 (+3.00%)")).toBeTruthy();
    act(() => store.set(candlesAtom, [bar]));
    expect(screen.queryByText("最后一天变化")).toBeNull();
  });

  it("separates session open from previous close and handles a zero reference", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "OANDA:EURUSD");
    store.set(timeframeAtom, "1m");
    const bar = { time: 60, open: 1, high: 2, low: 0, close: 2, volume: 0 };
    store.set(candlesAtom, [{ ...bar, time: 0, close: 0 }, bar]);
    store.set(quotesAtom, { "OANDA:EURUSD": {
      symbol: "OANDA:EURUSD", last: 2, open: 1, change: 1, changePct: 100, timestamp: 60000, volume: 0,
    } });
    render(<Provider store={store}><DataWindowPanel /></Provider>);
    expect(screen.queryByText("最后一天变化")).toBeNull();
    expect(screen.getByText("涨跌 (开盘)").parentElement?.textContent).toContain("+100.00%");
    expect(screen.getByText("涨跌").parentElement?.textContent).toContain("(—)");
  });

  it("does not leak live prices, open or quotes into a pending or revealed replay track", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "OANDA:EURUSD");
    store.set(timeframeAtom, "1m");
    const bar = { time: 60, open: 10, high: 15, low: 8, close: 13, volume: 90 };
    store.set(candlesAtom, [bar]);
    store.set(quotesAtom, { "OANDA:EURUSD": {
      symbol: "OANDA:EURUSD", last: 13, open: 10, change: 3, changePct: 30, timestamp: 60000, volume: 0,
    } });
    const track = { id: "replay", slot: 0 };
    const projection = {
      ...replay.replayClientStore.getState(),
      snapshot: { tracks: [track] } as replay.ReplayClientProjection["snapshot"],
      barsByTrack: {},
    };
    const spy = vi.spyOn(replay, "useReplayClientProjection").mockReturnValue(projection);
    const panel = () => <Provider store={store}><DataWindowPanel /></Provider>;
    const view = render(panel());
    expect(screen.queryByText("开盘价")).toBeNull();
    spy.mockReturnValue({ ...projection, barsByTrack: {
      replay: [{ ...bar, time: "2026-12-12T00:00:00Z", close: 11, complete: true }],
    } });
    view.rerender(panel());
    expect(screen.getByText("收盘价").parentElement?.textContent).toContain("11.");
    expect(screen.queryByText("涨跌 (开盘)")).toBeNull();
    expect(screen.queryByText("最后一天变化")).toBeNull();
  });
});

describe("DataWindowPanel quote changes", () => {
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
      symbol: "NASDAQ:AAPL", last: 12, prevClose: 10, change: 2, changePct: 20, timestamp: time * 1000, volume: 100,
    } });
    render(<Provider store={store}><DataWindowPanel /></Provider>);
    expect(screen.getByText("09:06")).toBeTruthy();
    expect(screen.getByText("+1.00 (+9.09%)")).toBeTruthy();
    act(() => store.set(crosshairAtom, { time, candle: null }));
    expect(screen.getByText("09:05")).toBeTruthy();
    expect(screen.getByText("最后一天变化").parentElement?.textContent).toContain("+2.00 (+20.00%)");
    expect(screen.queryByText("+1.00 (+9.09%)")).toBeNull();
  });
});
