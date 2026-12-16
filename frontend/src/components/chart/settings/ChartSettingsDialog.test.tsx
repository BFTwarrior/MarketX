import type { IChartApi } from "lightweight-charts";
import type { MarketQuote } from "@/types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider, useAtomValue } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeChartSlotAtom, chartLayoutPresetAtom } from "@/store/replayLayoutStore";
import { useChartRuntimeRefs } from "../runtime/chartRuntimeRefs";
import { useChartContextMenus } from "../runtime/useChartContextMenus";
import { ChartContextMenu } from "../ChartContextMenu";
import { chartTimeZoneAtom } from "@/store/chartStore";
import { settingsTimeZones } from "./settingsTimeZones";
import { appLanguageAtom } from "@/store/localeStore";
import { chartSettingsAtom, chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { marketSymbolFromMt5, BINANCE_BTCUSDT_PREVIEW } from "@/services/market-data/symbols";
import { ChartPaneHud } from "../ChartPaneHud";
import { ChartSettingsDialog } from "./ChartSettingsDialog";
import { chartSettingsCopy } from "./chartSettingsCopy";
import { symbolSettingsKind } from "./symbolSettings";

function instrument(name: string, path: string) {
  return marketSymbolFromMt5({ name, path, visible: true, digits: 2, point: 0.01, spread: 0, trade_mode: 0 });
}

const apple = instrument("AAPL", "Stocks/US");
const future = instrument("ESZ2026", "Futures/Index");
const continuous = instrument("ES1!", "Futures/Index");
const settlement = "使用结算价作为日图收盘价";
const roll = "根据合约变更调整";
const dividends = "调整股息数据";

function open(market = BINANCE_BTCUSDT_PREVIEW, chart?: IChartApi, quote?: MarketQuote) {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  store.set(chartSettingsDialogOpenAtom, true);
  const ui = (symbol: typeof market) => (
    <Provider store={store}>
      <ChartSettingsDialog chart={chart} quote={quote} market={symbol} symbol={symbol.id} />
    </Provider>
  );
  const view = render(ui(market));
  return { store, change: (next: typeof market) => view.rerender(ui(next)) };
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Chart settings by instrument", () => {
  it("updates just the applicable data rows on market changes", () => {
    const { change } = open();
    const panel = within(screen.getByRole("tabpanel"));
    const rows = () => panel.getAllByRole("checkbox").map((input) => input.parentElement?.querySelector("span")?.textContent);
    const base = ["K线颜色基于前一收盘价", "主体", "边框", "影线"];
    expect(rows()).toEqual(base);
    expect(screen.queryByText("时段")).toBeNull();
    change(apple);
    expect(rows()).toEqual([...base, dividends]);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "时段" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: dividends }).disabled).toBe(true);
    change(future);
    expect(rows()).toEqual([...base, settlement]);
    expect(screen.queryByText("时段")).toBeNull();
    change(continuous);
    expect(rows()).toEqual([...base, settlement, roll]);
    for (const name of [settlement, roll]) {
      expect(screen.getByRole<HTMLInputElement>("checkbox", { name }).disabled).toBe(true);
    }
    expect(screen.getAllByRole("tab")).toHaveLength(7);
    expect(panel.getByRole("button", { name: "时区" })).toBeTruthy();
    expect(panel.getByRole("button", { name: "精确度" })).toBeTruthy();
  });

  it("does not treat every commodity or index as a futures contract", () => {
    expect(symbolSettingsKind({ assetClass: "index" }, "SPX")).toBe("spot");
    expect(symbolSettingsKind({ assetClass: "commodity" }, "OIL")).toBe("spot");
    expect(symbolSettingsKind(undefined, "CME_MINI:ES2!")).toBe("continuous");
  });

  it("discards a cancelled candle change and applies a confirmed one", () => {
    const { store } = open();
    const before = store.get(chartSettingsAtom).symbol.bodyVisible;
    const toggle = () => fireEvent.click(screen.getByRole("checkbox", { name: "主体" }));
    toggle();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(store.get(chartSettingsAtom).symbol.bodyVisible).toBe(before);
    cleanup();
    const reopened = open();
    toggle();
    fireEvent.click(screen.getByRole("button", { name: "确认" }));
    expect(reopened.store.get(chartSettingsAtom).symbol.bodyVisible).toBe(!before);
  });

  it("provides each data label in all supported translations", () => {
    for (const locale of ["en", "ja", "ko", "vi", "zh-TW"] as const) {
      for (const key of [dividends, settlement, roll, "时段", "正常", "标识"]) {
        expect(chartSettingsCopy(locale, key)).not.toMatch(/^\s*$/);
        if (key !== "正常") expect(chartSettingsCopy(locale, key)).not.toBe(key);
      }
    }
  });
});

const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const control = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });

it("blocks every unavailable control, including nested dropdowns and color triggers", () => {
  const { change } = open();
  expect(control("K线颜色基于前一收盘价").disabled).toBe(true);
  tab("状态行");
  expect(control("最后一天变化值").disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: /买\/卖按钮/ }).matches(":disabled")).toBe(true);
  for (const name of ["交易", "警报", "事件"]) {
    tab(name);
    const panel = screen.getByRole("tabpanel");
    const controls = [...panel.querySelectorAll("input, button")];
    expect(controls.length).toBeGreaterThan(4);
    expect(controls.every((el) => el.matches(":disabled"))).toBe(true);
  }
  expect(screen.queryByText("股利")).toBeNull();
  change(apple);
  expect(control("股利").matches(":disabled")).toBe(true);
  expect(screen.queryByText("经济事件")).toBeNull();
  change(future);
  expect(screen.queryByText("收益")).toBeNull();
  expect(control("经济事件").matches(":disabled")).toBe(true);
});

it("requires matching quote fields and a locked axis for dependent options", () => {
  open();
  tab("坐标和线条");
  for (const name of ["前收线", "高低价线", "Bid/Ask线", "标签上显示星期几"]) {
    expect(control(name).matches(":disabled")).toBe(true);
  }
  expect(screen.getByRole("button", { name: "Bid和Ask" }).matches(":disabled")).toBe(true);
  const ratio = screen.getByRole<HTMLInputElement>("spinbutton", { name: "锁定比例" });
  expect(ratio.disabled).toBe(true);
  expect(control("锁定价格对K线比例").disabled).toBe(true);
});

it("captures the visible price ratio and enables supported quote fields", () => {
  const chart = {
    priceScale: (side: string) => ({
      width: () => side === "right" ? 72 : 0,
      getVisibleRange: () => ({ from: 100, to: 125 }),
    }),
    timeScale: () => ({ getVisibleLogicalRange: () => ({ from: 5, to: 55 }) }),
  } as unknown as IChartApi;
  const { store } = open(BINANCE_BTCUSDT_PREVIEW, chart, {
    symbol: BINANCE_BTCUSDT_PREVIEW.id, last: 112, change: 2, changePct: 1.82, volume: 300, timestamp: 1,
    prevClose: 110, high: 118, low: 102, bid: 111, ask: 113,
  });
  tab("坐标和线条");
  for (const name of ["前收线", "高低价线", "Bid/Ask线"]) expect(control(name).disabled).toBe(false);
  fireEvent.click(control("锁定价格对K线比例"));
  const ratio = screen.getByRole<HTMLInputElement>("spinbutton", { name: "锁定比例" });
  expect(ratio.disabled).toBe(false);
  expect(ratio.valueAsNumber).toBe(0.5);
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(store.get(chartSettingsAtom).scales.lockedPriceToBarRatio).toBe(0.5);
});

it("applies status fields, price precision and previous-bar change to the rendered header", () => {
  const { store } = open();
  const candles = [
    { time: 1, open: 15, high: 15, low: 10, close: 10, volume: 2 },
    { time: 2, open: 13, high: 14, low: 11, close: 12, volume: 321 },
  ];
  const { container } = render(
    <Provider store={store}>
      <ChartPaneHud symbol="BTCUSDT" exchange="Binance" timeframe="1m" precision={2}
        candles={candles} buySellButtonsVisible={false} onTrade={vi.fn()} />
    </Provider>,
  );
  const header = container.querySelector("[data-chart-pane-hud]")!;
  expect(header.textContent).toContain("12.00");
  fireEvent.click(screen.getByRole("button", { name: "精确度" }));
  expect(screen.getByRole("option", { name: "1/2" }).matches(":disabled")).toBe(true);
  fireEvent.click(screen.getByRole("option", { name: "1小数" }));
  tab("状态行");
  for (const name of ["标识", "标题", "成交量"]) fireEvent.click(control(name));
  expect(screen.getByRole("button", { name: "标题显示" }).matches(":disabled")).toBe(true);
  expect(header.textContent).not.toContain("BTCUSDT");
  expect(header.textContent).toContain("成交量 321");
  expect(store.get(chartSettingsAtom).status.titleVisible).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(header.textContent).not.toContain("BTCUSDT");
  expect(header.textContent).not.toContain("12.00");
  expect(header.textContent).toContain("+2.0 (+20.00%)");
  expect(header.textContent).toContain("成交量 321");
  expect(header.querySelector("svg")).toBeNull();
});

it("lists reference time zones in order and derives offsets for the date", () => {
  const winter = settingsTimeZones("zh", "Asia/Shanghai", new Date("2026-12-15T12:00:00Z"));
  expect(winter).toHaveLength(99);
  expect(new Set(winter.map(zone => zone.value)).size).toBe(99);
  expect(winter.slice(0, 6).map(zone => zone.label)).toEqual([
    "世界统一时间", "交易所", "(UTC-10) 檀香山", "(UTC-9) 锚地", "(UTC-9) 朱诺", "(UTC-8) 洛杉矶",
  ]);
  // These are the actual strings in the Simplified Chinese chart menu.
  const labels = new Map(winter.map(zone => [zone.value, zone.label]));
  expect(labels.get("America/Halifax")).toBe("(UTC-4) Halifax");
  expect(labels.get("Atlantic/Azores")).toBe("(UTC-1) Azores");
  expect(labels.get("Europe/London")).toBe("(UTC) 伦敦");
  expect(labels.get("Asia/Kabul")).toBe("(UTC+4:30) Kabul");
  expect(labels.get("Asia/Almaty")).toBe("(UTC+5) Astana");
  expect(winter.at(-1)?.label).toBe("(UTC+13:45) 查塔姆群岛");
  expect(winter.find(zone => zone.value === "America/New_York")?.label).toBe("(UTC-5) 纽约");
  const summer = settingsTimeZones("en", "Asia/Dili", new Date("2026-07-01T12:00:00Z"));
  expect(summer.find(zone => zone.value === "America/New_York")?.label).toBe("(UTC-4) New York");
  expect(summer.at(-1)?.value).toBe("Asia/Dili");
});

it("applies a previously missing zone and keeps a cancelled change out of the time scale", () => {
  const { store } = open();
  const select = () => fireEvent.click(screen.getByRole("button", { name: "时区" }));
  select();
  const honolulu = screen.getByRole("option", { name: "(UTC-10) 檀香山" });
  fireEvent.keyDown(honolulu, { key: "End" });
  expect(document.activeElement?.textContent).toContain("查塔姆群岛");
  fireEvent.click(honolulu);
  expect(store.get(chartTimeZoneAtom)).not.toBe("Pacific/Honolulu");
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(store.get(chartTimeZoneAtom)).toBe("Pacific/Honolulu");
  expect(store.get(chartSettingsAtom).scales.timeZone).toBe("Pacific/Honolulu");
  cleanup();
  const reopened = open();
  const initial = reopened.store.get(chartTimeZoneAtom);
  select();
  fireEvent.click(screen.getByRole("option", { name: /加德满都/ }));
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(reopened.store.get(chartTimeZoneAtom)).toBe(initial);
});

it("keeps the Hong Kong caption in the trigger and escapes the list before the dialog", () => {
  open();
  const trigger = screen.getByRole("button", { name: "时区" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: "(UTC+8) 中国香港" }));
  expect(trigger.textContent).toBe("(UTC+8) 中国香港");
  fireEvent.click(trigger);
  const selected = screen.getByRole("option", { selected: true });
  expect(selected.textContent).toBe(trigger.textContent);
  fireEvent.keyDown(selected, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("links confirmed title, candle and last-day values independently to the hovered bar", () => {
  const { store } = open();
  const candles = [
    { time: 86340, open: 10, high: 12, low: 9, close: 11, volume: 2 },
    { time: 86400, open: 13, high: 14, low: 11, close: 12, volume: 239.27 },
    { time: 86460, open: 10, high: 15, low: 8, close: 9, volume: 47 },
  ];
  const menu = vi.fn();
  const hud = (time?: number) => (
    <Provider store={store}>
      <ChartPaneHud symbol="BTCUSDT.P" providerSymbol="BTCUSDT" description="Bitcoin" exchange="Binance"
        timeframe="1m" precision={1} candles={candles} last={time ? candles[time - 1] : undefined} provider="binance"
        buySellButtonsVisible={false} onTrade={vi.fn()} />
    </Provider>
  );
  const { container, rerender } = render(hud(2));
  const text = (key: string) => container.querySelector(`[data-hud-field="${key}"]`)?.textContent;
  tab("状态行");
  expect(control("最后一天变化值").disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "标题显示" }));
  fireEvent.click(screen.getByRole("option", { name: "代码" }));
  for (const name of ["成交量", "最后一天变化值", "背景"]) fireEvent.click(control(name));
  expect(text("day")).toBe("−2.0 (−18.18%)");
  expect(store.get(chartSettingsAtom).status.lastDayChangeVisible).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(container.textContent).toContain("BTCUSDT.P·1·Binance");
  expect(text("volume")).toBe("成交量 239.27");
  expect(text("change")).toBe("+1.0 (+9.09%)");
  expect(text("day")).toBe("−2.0 (−18.18%)");
  rerender(hud(1));
  expect(text("change")).toBeUndefined();
  expect(text("day")).toBe("−2.0 (−18.18%)");
  rerender(hud());
  expect(text("open")).toBe("开=10.0");
  expect(text("close")).toBe("收=9.0");
  expect(text("change")).toBe("−3.0 (−25.00%)");
  expect(text("volume")).toBe("成交量 47");
  const more = within(container).getByRole("button", { name: "更多" });
  container.className = "chart-workspace";
  container.addEventListener("marketx:status-menu", menu);
  fireEvent.click(more);
  expect(menu).toHaveBeenCalledTimes(1);
});

it("previews status controls independently and restores them on cancel", () => {
  const { store } = open();
  const bars = [10, 11].map((close, time) => ({ time, open: 10, high: 11, low: 10, close, volume: 100 }));
  const { container } = render(
    <Provider store={store}>
      <ChartPaneHud symbol="AAPL" exchange="NASDAQ" timeframe="1D" precision={2}
        candles={bars} buySellButtonsVisible={false} onTrade={vi.fn()} />
    </Provider>,
  );
  const header = container.querySelector<HTMLElement>("[data-chart-pane-hud]")!;
  const before = header.textContent;
  tab("状态行");
  fireEvent.click(control("图表值"));
  expect(header.textContent).not.toContain("开=");
  expect(header.textContent).toContain("+1.00");
  fireEvent.click(control("K线变化值"));
  expect(header.textContent).not.toContain("+1.00");
  fireEvent.click(control("背景"));
  expect(header.style.backgroundColor).toBe("transparent");
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(header.textContent).toBe(before);
  expect(header.style.backgroundColor).not.toBe("transparent");
});

it("activates the focused pane before symbol and interval commands", () => {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  store.set(chartLayoutPresetAtom, "two_horizontal");
  const invoked: number[] = [];
  const record = () => invoked.push(store.get(activeChartSlotAtom));
  render(<Provider store={store}>
    <button data-toolbar-control="symbol" onClick={record} />
    <div data-toolbar-control="timeframes">
      <button onClick={record}><span className="top-toolbar-caret-hover" /></button>
    </div>
    <section data-chart-slot="1">
      <ChartPaneHud symbol="ETHUSDT" exchange="Binance" timeframe="15m" precision={2}
        candles={[]} buySellButtonsVisible={false} onTrade={vi.fn()} />
    </section>
  </Provider>);
  for (const name of ["变更品种", "变更周期"]) {
    const button = screen.getByRole("button", { name });
    fireEvent.focus(button);
    fireEvent.click(button);
  }
  expect(invoked).toEqual([1, 1]);
});

function TestWorkspace() {
  const rt = useChartRuntimeRefs();
  const candles = [{ time: 1, open: 13, high: 14, low: 11, close: 12, volume: 22 }];
  const chartSettings = useAtomValue(chartSettingsAtom);
  const { menu, setMenu } = useChartContextMenus({ rt, candles, slot: 0, ready: true, chartSettings });
  return <div className="chart-workspace">
    <div ref={rt.container} />
    <ChartPaneHud symbol="ETHUSDT" provider="binance" exchange="Binance" timeframe="15m" precision={1}
      candles={candles} buySellButtonsVisible={false} onTrade={vi.fn()} />
    {menu && <ChartContextMenu state={menu} symbol="ETHUSDT" candles={candles} precision={1}
      onClose={() => setMenu(null)} onLockTime={vi.fn()} timeLockActive={false}
      canManageDrawings={false} onTable={vi.fn()} onHide={vi.fn()} onAxis={vi.fn()} axisSide="right" />}
    <ChartSettingsDialog symbol="ETHUSDT" />
  </div>;
}

it("opens the series menu, previews edits from Settings, and cancels without writing", () => {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  const { container } = render(<Provider store={store}><TestWorkspace /></Provider>);
  const more = screen.getByRole("button", { name: "更多" });
  fireEvent.click(more);
  expect(more.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(document.querySelector('[data-chart-menu-action="settings"]')!);
  expect(more.getAttribute("aria-expanded")).toBe("false");
  tab("状态行");
  expect(control("最后一天变化值").disabled).toBe(true);
  fireEvent.click(control("标题"));
  expect(container.querySelector("[data-chart-pane-hud]")?.textContent).not.toContain("ETHUSDT");
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(container.querySelector("[data-chart-pane-hud]")?.textContent).toContain("ETHUSDT");
});
