import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Drawing } from "@/types";
import { activateChartPaneAtom } from "@/store/chartPaneCommands";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  createInitialChartPanes,
} from "@/store/replayLayoutStore";
import {
  crosshairAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  drawingsAtom,
  setSelectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { localStore } from "@/services/storage";
import { drawingsKey } from "@/store/chart/chartKernel";
import { drawingCommandManager } from "../history/CommandManager";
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

function sampleDrawing(id: string, symbol: string, layoutId: string, chartId: string): Drawing {
  return {
    id,
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 1,
    points: [{ time: 1, price: 2 }, { time: 2, price: 3 }],
    zIndex: 1,
    sync: { mode: "chart-only", symbol, layoutId, chartId },
  };
}

describe("drawing history chart scope", () => {
  it("keeps a chart-only edit available after switching to another chart", () => {
    const symbol = "BINANCE:BTCUSDT";
    const layoutId = "layout";
    const store = createStore();
    const panes = createInitialChartPanes();
    const drawing = sampleDrawing("line-a", symbol, layoutId, panes[0].id);
    panes[0] = { ...panes[0], symbol, initialized: true };
    panes[1] = { ...panes[1], symbol, initialized: true };
    store.set(appLanguageAtom, "zh");
    store.set(symbolAtom, symbol);
    store.set(timeframeAtom, panes[0].timeframe);
    store.set(drawingLayoutIdAtom, layoutId);
    store.set(drawingChartIdAtom, panes[0].id);
    store.set(chartLayoutPresetAtom, "two_horizontal");
    store.set(chartPanesAtom, panes);
    store.set(drawingsAtom, [drawing]);
    store.set(setSelectedDrawingIdsAtom, [drawing.id]);
    localStore.setChecked(drawingsKey(symbol), [drawing]);
    drawingCommandManager.clear();
    render(<Provider store={store}><ObjectTreePanel /></Provider>);

    fireEvent.click(screen.getByRole("button", { name: "锁定" }));
    expect(store.get(drawingsAtom)[0]?.locked).toBe(true);
    act(() => {
      store.set(crosshairAtom, { time: 54321, candle: null });
      store.set(activateChartPaneAtom, 0);
    });
    expect(store.get(crosshairAtom)?.time).toBe(54321);
    act(() => {
      store.set(crosshairAtom, { time: 12345, candle: null });
      store.set(activateChartPaneAtom, 1);
    });
    expect(store.get(activeChartSlotAtom)).toBe(1);
    expect(store.get(crosshairAtom)).toBeNull();
    expect(store.get(drawingsAtom)).toEqual([]);
    act(() => expect(drawingCommandManager.undo()).toBe(false));

    act(() => store.set(activateChartPaneAtom, 0));
    expect(store.get(drawingsAtom)[0]?.locked).toBe(true);
    act(() => expect(drawingCommandManager.undo()).toBe(true));
    expect(store.get(drawingsAtom)[0]?.locked).toBeUndefined();
    act(() => expect(drawingCommandManager.redo()).toBe(true));
    expect(store.get(drawingsAtom)[0]?.locked).toBe(true);
  });
});
