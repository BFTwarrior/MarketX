import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore } from "jotai";
import { localStore } from "@/services/storage";
import { chartLayoutPresetAtom, chartPanesAtom, createInitialChartPanes } from "@/store/replayLayoutStore";
import { drawingChartIdAtom, drawingLayoutIdAtom, drawingsAtom, symbolAtom } from "@/store/chart/chartAtoms";
import { drawingsKey } from "@/store/chart/chartKernel";
import type { Drawing } from "@/types";
import { CommandManager } from "../history/CommandManager";
import { canTransferDrawings, createChartDrawingTransfer } from "./chartDrawingTransfer";

const symbol = "BINANCE:BTCUSDT";
const source: Drawing = {
  id: "one", tool: "trendline", color: "#2962ff", lineWidth: 1,
  points: [{ time: 1, price: 2 }, { time: 2, price: 3 }],
  sync: { mode: "chart-only", symbol, layoutId: "layout", chartId: "main" },
};

function setup() {
  window.localStorage.clear();
  const store = createStore();
  store.set(symbolAtom, symbol);
  store.set(drawingLayoutIdAtom, "layout");
  store.set(drawingChartIdAtom, "main");
  store.set(drawingsAtom, [source]);
  store.set(chartLayoutPresetAtom, "two_horizontal");
  const panes = createInitialChartPanes();
  panes[0] = { ...panes[0], symbol, initialized: true };
  panes[1] = { ...panes[1], symbol, initialized: true };
  store.set(chartPanesAtom, panes);
  localStore.setChecked(drawingsKey(symbol), [source]);
  return store;
}

afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

describe("chart drawing transfer", () => {
  it("copies to the real target context and supports undo and redo", () => {
    const store = setup();
    const manager = new CommandManager();
    manager.execute(createChartDrawingTransfer(store, [source], "chart-2", "copy"));
    let saved = localStore.getChecked<Drawing[]>(drawingsKey(symbol), []);
    expect(saved).toHaveLength(2);
    expect(saved[0].id).toBe(source.id);
    expect(saved[1].id).not.toBe(source.id);
    expect(saved[1].sync?.chartId).toBe("chart-2");
    expect(store.get(drawingsAtom).map((drawing) => drawing.id)).toEqual([source.id]);
    manager.undo();
    expect(localStore.getChecked<Drawing[]>(drawingsKey(symbol), [])).toHaveLength(1);
    manager.redo();
    saved = localStore.getChecked<Drawing[]>(drawingsKey(symbol), []);
    expect(saved).toHaveLength(2);
  });

  it("moves only after the registry write succeeds and restores on undo", () => {
    const store = setup();
    const manager = new CommandManager();
    const command = createChartDrawingTransfer(store, [source], "chart-2", "move");
    const failure = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(() => manager.execute(command)).toThrow("quota");
    expect(store.get(drawingsAtom)).toEqual([source]);
    expect(manager.canUndo).toBe(false);
    failure.mockRestore();
    manager.execute(command);
    expect(store.get(drawingsAtom)).toEqual([]);
    expect(localStore.getChecked<Drawing[]>(drawingsKey(symbol), [])[0].sync?.chartId).toBe("chart-2");
    manager.undo();
    expect(store.get(drawingsAtom)[0].id).toBe(source.id);
  });

  it("keeps undo available when a target was edited after transfer", () => {
    const store = setup();
    const manager = new CommandManager();
    manager.execute(createChartDrawingTransfer(store, [source], "chart-2", "move"));
    const saved = localStore.getChecked<Drawing[]>(drawingsKey(symbol), []);
    localStore.setChecked(drawingsKey(symbol), [{ ...saved[0], color: "#ffffff" }]);
    expect(() => manager.undo()).toThrow("changed");
    expect(manager.canUndo).toBe(true);
    expect(localStore.getChecked<Drawing[]>(drawingsKey(symbol), [])[0].color).toBe("#ffffff");
  });

  it("retains history after a storage failure during undo or redo", () => {
    const store = setup();
    const manager = new CommandManager();
    manager.execute(createChartDrawingTransfer(store, [source], "chart-2", "move"));
    let failure = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(() => manager.undo()).toThrow("quota");
    expect(manager.canUndo).toBe(true);
    expect(store.get(drawingsAtom)).toEqual([]);
    failure.mockRestore();
    manager.undo();
    failure = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(() => manager.redo()).toThrow("quota");
    expect(manager.canRedo).toBe(true);
    expect(store.get(drawingsAtom)[0].id).toBe(source.id);
    failure.mockRestore();
    manager.redo();
    expect(store.get(drawingsAtom)).toEqual([]);
  });

  it("rejects mismatched scope and target symbols", () => {
    const store = setup();
    expect(canTransferDrawings([{ ...source, sync: { mode: "layout-symbol", symbol, layoutId: "layout" } }], symbol, "layout", "main")).toBe(false);
    const panes = store.get(chartPanesAtom).map((pane) => pane.id === "chart-2" ? { ...pane, symbol: "OTHER" } : pane);
    store.set(chartPanesAtom, panes);
    expect(() => createChartDrawingTransfer(store, [source], "chart-2", "copy").execute()).toThrow("unavailable");
    expect(store.get(drawingsAtom)).toEqual([source]);
  });
});
