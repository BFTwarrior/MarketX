import { createStore } from "jotai";
import { localStore } from "@/services/storage";
import { backendSessionAtom } from "@/store/authStore";
import { chartLayoutPresetAtom, chartPanesAtom, visibleChartSlots } from "@/store/replayLayoutStore";
import { drawingChartIdAtom, drawingLayoutIdAtom, drawingsAtom, selectedDrawingIdAtom, selectedDrawingIdsAtom, symbolAtom } from "@/store/chart/chartAtoms";
import { drawingsKey } from "@/store/chart/chartKernel";
import type { Drawing } from "@/types";
import { uid } from "@/utils/id";
import { decodeDrawingList, encodeDrawing, encodeDrawingList } from "../persistence/drawingCodec";
import { drawingBelongsToSyncContext, drawingSyncBinding } from "../persistence/drawingSyncScope";
import type { Command } from "../history/CommandManager";

type Store = ReturnType<typeof createStore>;
export type TransferMode = "copy" | "move";

export function canTransferDrawings(drawings: readonly Drawing[], symbol: string, layoutId: string, chartId: string): boolean {
  return drawings.length > 0 && drawings.every((drawing) =>
    drawing.sync?.mode === "chart-only" && drawing.sync.symbol === symbol &&
    drawing.sync.layoutId === layoutId && drawing.sync.chartId === chartId &&
    !drawing.group && !drawing.execution,
  );
}

export function createChartDrawingTransfer(
  store: Store,
  selected: readonly Drawing[],
  targetId: string,
  mode: TransferMode,
): Command {
  const symbol = store.get(symbolAtom);
  const layoutId = store.get(drawingLayoutIdAtom);
  const sourceId = store.get(drawingChartIdAtom);
  const source = selected.map((drawing) => encodeDrawing(drawing));
  const copies = source.map((drawing) => ({
    ...structuredClone(drawing),
    id: mode === "copy" ? uid("dw") : drawing.id,
    sync: drawingSyncBinding("chart-only", { symbol, layoutId, chartId: targetId }),
    clientRevision: (mode === "copy" ? 0 : drawing.clientRevision ?? 0) + 1,
    serverRevision: undefined,
    updatedAt: Date.now(),
  }));
  const sourceIds = new Set(source.map((drawing) => drawing.id));
  const copyIds = new Set(copies.map((drawing) => drawing.id));
  const key = drawingsKey(symbol);

  const apply = (undo: boolean) => {
    if (store.get(backendSessionAtom)) throw new Error("Drawing transfer requires local mode");
    const panes = store.get(chartPanesAtom);
    const slots = visibleChartSlots(store.get(chartLayoutPresetAtom));
    const target = panes.find((pane) => pane.id === targetId && slots.includes(pane.slot));
    if ((!undo && (!target?.initialized || target.symbol !== symbol || store.get(drawingLayoutIdAtom) !== layoutId)) || targetId === sourceId ||
        !canTransferDrawings(source, symbol, layoutId, sourceId)) {
      throw new Error("Drawing transfer target is unavailable");
    }
    const decoded = decodeDrawingList(localStore.getChecked<unknown>(key, []));
    if (decoded.quarantined.length) throw new Error("Drawing registry contains unsupported data");
    const registry = decoded.drawings;
    if (new Set(registry.map((drawing) => drawing.id)).size !== registry.length) {
      throw new Error("Drawing registry contains duplicate ids");
    }
    const expected = undo ? copies : source;
    for (const drawing of expected) {
      const current = registry.find((item) => item.id === drawing.id);
      if (!current || JSON.stringify(encodeDrawing(current)) !== JSON.stringify(encodeDrawing(drawing))) {
        throw new Error("Drawing changed since transfer was prepared");
      }
    }
    if (!undo && mode === "copy" && registry.some((drawing) => copyIds.has(drawing.id))) {
      throw new Error("Drawing transfer id already exists");
    }
    let next: Drawing[];
    if (undo) {
      next = registry.filter((drawing) => !copyIds.has(drawing.id));
      if (mode === "move") next.push(...source);
    } else {
      next = mode === "move" ? registry.filter((drawing) => !sourceIds.has(drawing.id)) : [...registry];
      next.push(...copies);
    }
    localStore.setChecked(key, encodeDrawingList(next));
    const currentContext = { symbol: store.get(symbolAtom), layoutId: store.get(drawingLayoutIdAtom), chartId: store.get(drawingChartIdAtom) };
    if (currentContext.symbol === symbol) {
      store.set(drawingsAtom, next.filter((drawing) => drawingBelongsToSyncContext(drawing, currentContext)));
      const currentIds = new Set(store.get(drawingsAtom).map((drawing) => drawing.id));
      const remaining = [...store.get(selectedDrawingIdsAtom)].filter((id) => currentIds.has(id));
      store.set(selectedDrawingIdsAtom, new Set(remaining));
      store.set(selectedDrawingIdAtom, remaining.length === 1 ? remaining[0] : null);
    }
  };
  return { label: mode === "copy" ? "Copy Drawings" : "Move Drawings", execute: () => apply(false), undo: () => apply(true) };
}
