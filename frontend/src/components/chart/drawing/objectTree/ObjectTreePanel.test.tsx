import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  drawingCommandManager.clear();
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
    fireEvent.contextMenu(document.querySelector("[data-object-id]")!);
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
    fireEvent.contextMenu(document.querySelector("[data-object-id='line-1']") as HTMLElement);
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
    fireEvent.contextMenu(document.querySelector("[data-object-id]")!);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    expect(JSON.parse(writeText.mock.calls[0][0])[0].id).toBe(drawing.id);
  });
});

describe("ObjectTreePanel transfers and tab navigation", () => {
  it("allows moving above the instrument but disables moving past the bottom", () => {
    const store = createStore();
    store.set(appLanguageAtom, "zh");
    store.set(drawingsAtom, [sampleDrawing("only")]);
    render(<Provider store={store}><ObjectTreePanel /></Provider>);
    fireEvent.contextMenu(document.querySelector("[data-object-id=only]") as HTMLElement);
    expect((screen.getByRole("button", { name: "上移" }) as HTMLButtonElement).disabled).toBe(false);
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

    fireEvent.contextMenu(document.querySelector("[data-object-id]")!);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    const target = screen.getByRole("button", { name: "图表 2" });
    expect(target.classList.contains("h-8")).toBe(true);
    fireEvent.click(target);
    expect(getCachedDrawingsForContext({ symbol, layoutId: "layout", chartId: "chart-2" })).toHaveLength(1);
    expect(store.get(drawingsAtom)).toHaveLength(1);
    act(() => { drawingCommandManager.undo(); });
    expect(getCachedDrawingsForContext({ symbol, layoutId: "layout", chartId: "chart-2" })).toHaveLength(0);

    fireEvent.contextMenu(document.querySelector("[data-object-id]")!);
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
    expect(document.querySelector("[data-object-id=old] [data-object-updated-at]")?.getAttribute("data-object-updated-at")).toBe("—");
    expect(document.querySelector("[data-object-id=new] [data-object-updated-at]")?.getAttribute("data-object-updated-at")).toContain("2026");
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

function setup(grouped = false) {
  const store = createStore();
  const group = grouped ? { id: "folder", name: "Group" } : undefined;
  store.set(drawingsAtom, ["a", "b", "c"].map((id, i) => ({
    ...sampleDrawing(id), zIndex: 3 - i, group: i < 2 ? group : undefined,
  })));
  render(<Provider store={store}><ObjectTreePanel /></Provider>);
  const row = (id: string) => document.querySelector<HTMLElement>(`[data-tree-node="${id}"]`)!;
  const list = document.querySelector<HTMLElement>("[data-tree-list]")!;
  const rect = (top: number, height: number) => () => new DOMRect(50, top, 300, height);
  list.getBoundingClientRect = rect(50, 400);
  list.setPointerCapture = vi.fn();
  row("__price_series__").getBoundingClientRect = rect(62, 38);
  if (grouped) row("folder").getBoundingClientRect = rect(100, 114);
  ["a", "b", "c"].forEach((id, i) => {
    row(id).getBoundingClientRect = rect((grouped ? 138 : 100) + i * 38, 38);
  });
  const at = (y: number, x = 110) => ({ clientX: x, clientY: y, button: 0, pointerId: 3, isPrimary: true });
  const order = () => Array.from(document.querySelectorAll<HTMLElement>("[data-object-id]"), item => item.dataset.objectId);
  return { row, list, at, order };
}

describe("Object tree pointer sorting", () => {
  it("keeps rows stationary and commits the indicated gap in either direction", () => {
    const { row, list, at, order } = setup();
    fireEvent.pointerDown(row("a"), at(119));
    fireEvent.pointerMove(list, at(157));
    expect(row("a").getAttribute("data-dragging")).toBe("true");
    expect(row("a").style.transform).toBe("");
    expect(row("b").style.transform).toBe("");
    expect(list.querySelector("[data-drop-line]")).toBeTruthy();
    expect(row("a").draggable).toBe(false);
    const ghost = document.querySelector<HTMLElement>("[data-tree-ghost]")!;
    expect(ghost.style.opacity).toBe("0.5");
    expect(ghost.style.pointerEvents).toBe("none");
    expect(ghost.style.transform).toContain("110px, 157px");
    expect(ghost.querySelector("button")).toBeNull();
    expect(ghost.textContent).toBe(row("a").textContent);
    fireEvent.pointerUp(list, at(157));
    expect(document.querySelector("[data-tree-ghost]")).toBeNull();
    expect(order()).toEqual(["b", "a", "c"]);
    expect(row("a").style.transform).toBe("");
    act(() => { drawingCommandManager.undo(); });
    expect(order()).toEqual(["a", "b", "c"]);
    fireEvent.pointerDown(row("c"), at(195));
    fireEvent.pointerMove(list, at(115));
    expect(list.querySelector("[data-drop-line]")).toBeTruthy();
    fireEvent.pointerUp(list, at(115));
    expect(order()).toEqual(["c", "a", "b"]);
  });

  it.each([["a", 119, 77], ["__price_series__", 81, 119]] as const)(
    "moves %s across the instrument boundary and undoes it",
    (id, start, end) => {
      const { row, list, at } = setup();
      const ids = () => Array.from(list.children, child => child.getAttribute("data-tree-node"));
      fireEvent.pointerDown(row(id), at(start));
      fireEvent.pointerMove(list, at(end));
      fireEvent.pointerUp(list, at(end));
      expect(ids()).toEqual(["a", "__price_series__", "b", "c"]);
      act(() => { drawingCommandManager.undo(); });
      expect(ids()).toEqual(["__price_series__", "a", "b", "c"]);
      act(() => { drawingCommandManager.redo(); });
      expect(ids()).toEqual(["a", "__price_series__", "b", "c"]);
    },
  );

  it.each(["outside", "cancel", "escape", "return", "lost"])("cancels without committing on %s", mode => {
    const { row, list, at, order } = setup();
    fireEvent.pointerDown(row("a"), at(119));
    fireEvent.pointerMove(list, at(193));
    if (mode === "escape") fireEvent.keyDown(document, { key: "Escape" });
    if (mode === "cancel") fireEvent.pointerCancel(list, at(193));
    if (mode === "lost") fireEvent.lostPointerCapture(list, at(193));
    if (mode === "return") fireEvent.pointerMove(list, at(119));
    fireEvent.pointerUp(list, at(mode === "return" ? 119 : 193, mode === "outside" ? 10 : 110));
    expect(order()).toEqual(["a", "b", "c"]);
    expect(document.querySelector("[data-dragging]")).toBeNull();
    expect(document.querySelector("[data-tree-ghost]")).toBeNull();
    expect(row("b").style.transform).toBe("");
  });

  it("moves an expanded group as a block and keeps its members scoped", () => {
    const { row, list, at, order } = setup(true);
    fireEvent.pointerDown(row("a"), at(157));
    fireEvent.pointerMove(list, at(195));
    fireEvent.pointerUp(list, at(195));
    expect(document.querySelector("[data-tree-ghost]")).toBeNull();
    expect(order()).toEqual(["b", "a", "c"]);
    fireEvent.pointerDown(row("folder").firstElementChild!, at(119));
    fireEvent.pointerMove(list, at(233));
    expect(row("c").style.transform).toBe("");
    expect(list.querySelector("[data-drop-line]")).toBeTruthy();
    fireEvent.pointerUp(list, at(233));
    expect(order()).toEqual(["c", "b", "a"]);
  });

  it("excludes the series from Shift selection without changing candle visibility", () => {
    const { row, list } = setup();
    fireEvent.click(row("a"));
    fireEvent.keyDown(window, { key: "Shift", shiftKey: true });
    const series = row("__price_series__");
    expect(series.getAttribute("aria-disabled")).toBe("true");
    const eye = series.querySelector("button")!;
    expect(eye.disabled).toBe(true);
    fireEvent.click(eye, { shiftKey: true });
    expect(eye.getAttribute("aria-pressed")).toBe("false");
    expect(fireEvent.mouseDown(row("c"), { shiftKey: true })).toBe(false);
    fireEvent.click(series, { shiftKey: true });
    expect(row("a").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(row("c"), { shiftKey: true });
    expect(list.querySelectorAll('[data-selected="true"]')).toHaveLength(3);
    fireEvent.keyUp(window, { key: "Shift" });
    expect(eye.disabled).toBe(false);
    expect(row("a").classList.contains("outline-none")).toBe(true);
    expect(row("c").classList.contains("outline-none")).toBe(true);
    expect(series.getAttribute("aria-disabled")).toBe("false");
    expect(series.querySelector("button")?.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves action buttons and click jitter alone", () => {
    const { row, list, at, order } = setup();
    fireEvent.pointerDown(row("a").querySelector("button")!, at(119));
    fireEvent.pointerMove(list, at(195));
    fireEvent.pointerUp(list, at(195));
    fireEvent.pointerDown(row("a"), at(119));
    fireEvent.pointerMove(list, at(121));
    fireEvent.pointerUp(list, at(121));
    expect(list.setPointerCapture).not.toHaveBeenCalled();
    expect(order()).toEqual(["a", "b", "c"]);
  });
});

it("keeps empty nested folders after extracting the last item, undo, redo and reload", () => {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  store.set(drawingsAtom, [sampleDrawing("solo")]);
  store.set(setSelectedDrawingIdsAtom, ["solo"]);
  const view = render(<Provider store={store}><ObjectTreePanel /></Provider>);
  const group = screen.getByRole("button", { name: "创建组" });
  fireEvent.click(group);
  fireEvent.click(group);
  const list = document.querySelector<HTMLElement>("[data-tree-list]")!;
  const folders = () => document.querySelectorAll("[data-object-group]");
  expect(folders()).toHaveLength(2);
  list.getBoundingClientRect = () => new DOMRect(50, 50, 300, 400);
  list.setPointerCapture = vi.fn();
  list.querySelectorAll<HTMLElement>("[data-tree-node]").forEach((row, i) => {
    row.getBoundingClientRect = () => new DOMRect(50, 62 + i * 38, 300, 38);
  });
  const at = (clientY: number) => ({ clientX: 90, clientY, button: 0, pointerId: 3, isPrimary: true });
  const solo = () => document.querySelector<HTMLElement>('[data-tree-node="solo"]')!;
  fireEvent.pointerDown(solo(), at(195));
  fireEvent.pointerMove(list, at(95));
  fireEvent.pointerUp(list, at(95));
  expect(solo().dataset.depth).toBe("0");
  expect(folders()).toHaveLength(2);
  act(() => { drawingCommandManager.undo(); });
  expect(solo().dataset.depth).toBe("2");
  act(() => { drawingCommandManager.redo(); });
  expect(solo().dataset.depth).toBe("0");
  view.unmount();
  const [key] = localStore.keysByPrefix("marketx.tree.v1.");
  expect(key).toBeDefined();
  const reloaded = createStore();
  reloaded.set(drawingsAtom, store.get(drawingsAtom));
  render(<Provider store={reloaded}><ObjectTreePanel /></Provider>);
  expect(folders()).toHaveLength(2);
  expect(folders()[0].contains(folders()[1])).toBe(true);
  expect(folders()[0].contains(solo())).toBe(false);
  act(() => { reloaded.set(symbolAtom, "BINANCE:OTHER"); });
  expect(folders()).toHaveLength(0);
});

it("scopes sync to the clicked child, and only applies it to siblings from the folder menu", () => {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  const group = { id: "folder", name: "Levels" };
  store.set(drawingsAtom, ["left", "right"].map(id => ({ ...sampleDrawing(id), group })));
  render(<Provider store={store}><ObjectTreePanel /></Provider>);
  const modes = () => store.get(drawingsAtom).map(d => d.sync?.mode);
  fireEvent.contextMenu(document.querySelector('[data-object-id="right"]')!);
  fireEvent.click(screen.getByRole("button", { name: "全局同步" }));
  expect(modes()).toEqual([undefined, "global"]);
  fireEvent.contextMenu(screen.getByText("Levels"));
  fireEvent.click(screen.getByRole("button", { name: "同步到所有图表" }));
  expect(modes()).toEqual(["layout-symbol", "layout-symbol"]);
  act(() => { drawingCommandManager.undo(); });
  expect(modes()).toEqual([undefined, "global"]);
});
