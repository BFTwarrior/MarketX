import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appLanguageAtom } from "@/store/localeStore";
import { chartSettingsAtom, chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { marketSymbolFromMt5, BINANCE_BTCUSDT_PREVIEW } from "@/services/market-data/symbols";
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

function open(market = BINANCE_BTCUSDT_PREVIEW) {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  store.set(chartSettingsDialogOpenAtom, true);
  const ui = (symbol: typeof market) => (
    <Provider store={store}>
      <ChartSettingsDialog market={symbol} symbol={symbol.id} />
    </Provider>
  );
  const view = render(ui(market));
  return { store, change: (next: typeof market) => view.rerender(ui(next)) };
}

beforeEach(() => {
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
      for (const key of [dividends, settlement, roll, "时段", "正常"]) {
        expect(chartSettingsCopy(locale, key)).not.toMatch(/^\s*$/);
        if (key !== "正常") expect(chartSettingsCopy(locale, key)).not.toBe(key);
      }
    }
  });
});
