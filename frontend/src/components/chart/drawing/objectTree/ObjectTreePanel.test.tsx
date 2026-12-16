import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Drawing } from "@/types";
import {
  drawingsAtom,
  selectedDrawingIdsAtom,
  setSelectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { activeChartSlotAtom, candleVisibilityAtom, chartLayoutPresetAtom, chartPanesAtom, createInitialChartPanes } from "@/store/replayLayoutStore";
import { drawingChartIdAtom, drawingLayoutIdAtom, getCachedDrawingsForContext } from "@/store/chartStore";
import { localStore } from "@/services/storage";
import { drawingsKey } from "@/store/chart/chartKernel";
import { drawingCommandManager } from "../history/CommandManager";
import { ChartPaneHud } from "../../ChartPaneHud";
import { ObjectTreePanel } from "./ObjectTreePanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sampleDrawing(id: string): Drawing {
  return {
    id,
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 1,
    points: [{ time: 1, price: 2 }, { time: 2, price: 3 }],
    zIndex: 1,
  };
}

describe("ObjectTreePanel", () => {
  it("toggles the candle eye for the active chart slot", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(activeChartSlotAtom, 1);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);

    const eye = screen.getByRole("button", { name: "隐藏 BTCUSDT · Binance, 1天" });
    fireEvent.click(eye);
    expect(store.get(candleVisibilityAtom)[1]).toBe(false);
    expect(screen.getByRole("button", { name: "显示 K 线 BTCUSDT · Binance, 1天" })).toBeTruthy();
    act(() => { store.set(activeChartSlotAtom, 0); });
    expect(screen.getByRole("button", { name: "隐藏 BTCUSDT · Binance, 1天" })).toBeTruthy();
    act(() => { store.set(activeChartSlotAtom, 1); });
    expect(screen.getByRole("button", { name: "显示 K 线 BTCUSDT · Binance, 1天" })).toBeTruthy();
  });

  it("animates sibling displacement and commits a dropped drawing order", () => {
    const store = createStore();
    const top = { ...sampleDrawing("top"), zIndex: 2 };
    const bottom = { ...sampleDrawing("bottom"), zIndex: 1 };
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [top, bottom]);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);

    const source = document.querySelector("[data-object-id='bottom']") as HTMLElement;
    const target = document.querySelector("[data-object-id='top']") as HTMLElement;
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
      getData: vi.fn(() => "bottom"),
    };
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    expect(target.style.transform).toBe("translateY(38px)");
    fireEvent.drop(target, { dataTransfer });
    expect(store.get(drawingsAtom).find((drawing) => drawing.id === "bottom")?.zIndex).toBe(2);
  });

  it("shares the active pane visibility across tabs and the chart legend", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, []);
    const bar = { time: 60, open: 10, high: 12, low: 9, close: 11, volume: 100 };
    render(<Provider store={store}>
      <ChartPaneHud symbol="ETHUSDT" exchange="Binance" timeframe="15m" precision={2}
        candles={[bar]} last={bar} buySellButtonsVisible={false} onTrade={() => {}} />
      <ObjectTreePanel />
    </Provider>);
    expect(document.querySelector('[data-hud-field="close"]')).toBeTruthy();
    expect(screen.queryByText("此图表上暂无绘图")).toBeNull();
    expect(screen.queryByRole("button", { name: "复制" })).toBeNull();
    const tree = screen.getByRole("tab", { name: "对象树" });
    fireEvent.keyDown(tree, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "数据窗口" }));
    const slot = store.get(activeChartSlotAtom);
    fireEvent.click(screen.getByRole("button", { name: "隐藏" }));
    fireEvent.click(tree);
    fireEvent.click(screen.getByRole("tab", { name: "数据窗口" }));
    expect(screen.getByRole("button", { name: "显示" })).toBeTruthy();
    expect(store.get(candleVisibilityAtom)[slot]).toBe(false);
    expect(document.querySelector('[data-hud-field="close"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "显示 K 线" }));
    expect(document.querySelector('[data-hud-field="close"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "隐藏" }));
    act(() => { store.set(activeChartSlotAtom, 1); });
    expect(screen.getByRole("button", { name: "隐藏" })).toBeTruthy();
    act(() => { store.set(activeChartSlotAtom, slot); });
    fireEvent.click(screen.getByRole("button", { name: "显示" }));
    expect(store.get(candleVisibilityAtom)[slot]).toBe(true);
  });

  it("uses measured tabs and keeps selection actions disabled without selected drawings", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(drawingsAtom, [sampleDrawing("line-1")]);

    render(
      <Provider store={store}>
        <ObjectTreePanel />
      </Provider>,
    );

    expect(screen.getByText("BTCUSDT · Binance, 1天")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "对象树" }).classList.contains("h-7")).toBe(true);
    expect(screen.getByRole("tab", { name: "数据窗口" }).classList.contains("text-[14px]")).toBe(true);

    for (const label of ["创建组", "克隆", "折叠分组"]) {
      expect(screen.getByRole("button", { name: label }).hasAttribute("disabled")).toBe(true);
    }
  });
});

describe("ObjectTreePanel selection and grouping", () => {
  it("selects drawings and disables copy when the clipboard is unavailable", () => {
    const store = createStore();
    const drawing = sampleDrawing("line-1");
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(drawingsAtom, [drawing]);

    render(
      <Provider store={store}>
        <ObjectTreePanel />
      </Provider>,
    );

    fireEvent.click(document.querySelector("[data-object-id='line-1']") as HTMLElement);
    expect(store.get(selectedDrawingIdsAtom).has(drawing.id)).toBe(true);
    expect((screen.getByRole("button", { name: "克隆" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "复制" }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector("[data-object-id='line-1']")?.classList.contains("h-[38px]")).toBe(true);
  });

  it("clones selected drawings, groups a selection, and renames from the row menu", () => {
    const store = createStore();
    const first = sampleDrawing("line-1");
    const second = { ...sampleDrawing("line-2"), zIndex: 2 };
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(drawingsAtom, [first, second]);
    store.set(setSelectedDrawingIdsAtom, [first.id]);

    render(
      <Provider store={store}>
        <ObjectTreePanel />
      </Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "克隆" }));
    expect(store.get(drawingsAtom)).toHaveLength(3);
    expect(store.get(drawingsAtom).some((drawing) => drawing.id === first.id)).toBe(true);

    act(() => { store.set(setSelectedDrawingIdsAtom, [first.id, second.id]); });
    expect((screen.getByRole("button", { name: "创建组" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "创建组" }));
    expect(store.get(drawingsAtom).find((drawing) => drawing.id === first.id)?.group?.id)
      .toBe(store.get(drawingsAtom).find((drawing) => drawing.id === second.id)?.group?.id);
    expect(document.querySelector("[data-object-group] [data-object-id='line-1']")).toBeTruthy();
    const toggleGroups = document.querySelector<HTMLButtonElement>('[data-object-tree] button[aria-label="折叠分组"]')!;
    fireEvent.click(toggleGroups);
    expect(document.querySelector("[data-object-id='line-1']")).toBeNull();
    fireEvent.click(toggleGroups);
    expect(document.querySelector("[data-object-id='line-1']")).toBeTruthy();

    store.set(setSelectedDrawingIdsAtom, [first.id]);
    fireEvent.click(document.querySelector("[data-object-id='line-1'] button[aria-label='更多']") as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByRole("textbox", { name: "重命名绘图" });
    fireEvent.change(input, { target: { value: "Breakout" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(store.get(drawingsAtom).find((drawing) => drawing.id === first.id)?.name).toBe("Breakout");
  });

  it("retains row lock, visibility, and removal actions", () => {
    const store = createStore();
    const drawing = sampleDrawing("line-1");
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [drawing]);
    store.set(setSelectedDrawingIdsAtom, [drawing.id]);

    render(
      <Provider store={store}>
        <ObjectTreePanel />
      </Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "锁定" }));
    expect(store.get(drawingsAtom)[0]?.locked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "隐藏" }));
    expect(store.get(drawingsAtom)[0]?.visible).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "删除" }));
    expect(store.get(drawingsAtom)).toEqual([]);
  });

  it("copies the selected drawing to an available clipboard", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const store = createStore();
    const drawing = sampleDrawing("copy-me");
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [drawing]);
    store.set(setSelectedDrawingIdsAtom, [drawing.id]);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    fireEvent.click(screen.getAllByRole("button", { name: "复制" })[1]);
    expect(JSON.parse(writeText.mock.calls[0][0])[0].id).toBe(drawing.id);
  });
});

describe("ObjectTreePanel transfers and tab navigation", () => {
  it("disables moves at the ends of the drawing tree", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [sampleDrawing("only")]);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);
    fireEvent.click(document.querySelector("[data-object-id=only] button[aria-label=更多]") as HTMLElement);
    expect((screen.getByRole("button", { name: "上移" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "下移" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("copies and moves selected chart-only drawings through the target menus", () => {
    const symbol = "BINANCE:BTCUSDT";
    const store = createStore();
    const drawing: Drawing = { ...sampleDrawing("transfer"), sync: { mode: "chart-only", symbol, layoutId: "layout", chartId: "main" } };
    const panes = createInitialChartPanes();
    panes[0] = { ...panes[0], symbol, initialized: true };
    panes[1] = { ...panes[1], symbol, initialized: true };
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, symbol);
    store.set(drawingLayoutIdAtom, "layout");
    store.set(drawingChartIdAtom, "main");
    store.set(chartLayoutPresetAtom, "two_horizontal");
    store.set(chartPanesAtom, panes);
    store.set(drawingsAtom, [drawing]);
    store.set(setSelectedDrawingIdsAtom, [drawing.id]);
    localStore.setChecked(drawingsKey(symbol), [drawing]);
    drawingCommandManager.clear();
    render(<Provider store={store}><ObjectTreePanel /></Provider>);

    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    const target = screen.getByRole("button", { name: "图表 2" });
    expect(target.classList.contains("h-8")).toBe(true);
    fireEvent.click(target);
    expect(getCachedDrawingsForContext({ symbol, layoutId: "layout", chartId: "chart-2" })).toHaveLength(1);
    expect(store.get(drawingsAtom)).toHaveLength(1);
    act(() => { drawingCommandManager.undo(); });
    expect(getCachedDrawingsForContext({ symbol, layoutId: "layout", chartId: "chart-2" })).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "移动到图表" }));
    fireEvent.click(screen.getByRole("button", { name: "图表 2" }));
    expect(store.get(drawingsAtom)).toHaveLength(0);
    expect(getCachedDrawingsForContext({ symbol, layoutId: "layout", chartId: "chart-2" })[0]?.id).toBe(drawing.id);
    act(() => { drawingCommandManager.undo(); });
    expect(store.get(drawingsAtom)[0]?.id).toBe(drawing.id);
    drawingCommandManager.clear();
    window.localStorage.removeItem(drawingsKey(symbol));
  });

  it("shows recorded modification dates and a dash for historical drawings", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [sampleDrawing("old"), { ...sampleDrawing("new"), updatedAt: Date.UTC(2026, 11, 12, 12) }]);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);
    expect(document.querySelector("[data-object-id=old] [data-object-updated-at]")?.textContent).toBe("—");
    expect(document.querySelector("[data-object-id=new] [data-object-updated-at]")?.textContent).toContain("2026");
  });

  it("switches to the data window without rendering the object-tree toolbar", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, "BINANCE:BTCUSDT");
    store.set(timeframeAtom, "1D");
    store.set(drawingsAtom, [sampleDrawing("line-1")]);

    render(
      <Provider store={store}>
        <ObjectTreePanel />
      </Provider>,
    );

    fireEvent.click(screen.getByRole("tab", { name: "数据窗口" }));
    expect(document.querySelector("[data-object-tree] [data-data-window]")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "克隆" })).toBeNull();
  });

  it("extends the canvas selection in layer order and accepts chart-side selection", () => {
    const store = createStore();
    store.set(drawingsAtom, ["a", "b", "c"].map((id, zIndex) => ({ ...sampleDrawing(id), zIndex })));
    render(<Provider store={store}><ObjectTreePanel /></Provider>);
    const row = (id: string) => document.querySelector<HTMLElement>(`[data-object-id="${id}"]`)!;
    fireEvent.click(row("c"));
    fireEvent.click(row("a"), { shiftKey: true });
    expect([...store.get(selectedDrawingIdsAtom)]).toEqual(["c", "b", "a"]);
    fireEvent.click(row("b"), { ctrlKey: true });
    expect([...store.get(selectedDrawingIdsAtom)]).toEqual(["c", "a"]);
    act(() => store.set(setSelectedDrawingIdsAtom, ["b"]));
    expect(row("b").getAttribute("data-selected")).toBe("true");
    fireEvent.keyDown(row("a"), { key: "Enter" });
    expect([...store.get(selectedDrawingIdsAtom)]).toEqual(["a"]);
  });
});
