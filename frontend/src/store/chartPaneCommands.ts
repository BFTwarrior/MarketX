import { atom, type Getter, type Setter } from "jotai";
import type { Timeframe } from "@/types";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  chartSyncOptionsAtom,
  initializePanesForPreset,
  updatePaneSelection,
  visibleChartSlots,
} from "@/store/replayLayoutStore";
import {
  crosshairAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import {
  drawingCommandManager,
  drawingHistoryScopeKey,
} from "@/components/chart/drawing/history/CommandManager";
import { setSymbolAtom, setTimeframeAtom } from "@/store/chart/symbolDomain";
import { setDrawingLayoutContextAtom } from "@/store/chart/workspaceDomain";
import { marketCandleSeriesAtom } from "@/store/marketDataStore";
import { candlesAtom, loadingAtom } from "@/store/chart/chartAtoms";

export interface PaneProjectionSnapshot {
  slot: number;
  symbol: string;
  timeframe: Timeframe;
}

export const activateChartPaneAtom = atom(
  null,
  (get, set, slot: number) => {
    if (!visibleChartSlots(get(chartLayoutPresetAtom)).includes(slot)) return;
    const current = get(chartPanesAtom);
    const pane = current.find((candidate) => candidate.slot === slot);
    if (!pane) return;

    const symbol = pane.initialized ? pane.symbol : get(symbolAtom);
    const timeframe = pane.initialized ? pane.timeframe : get(timeframeAtom);
    const currentScope = drawingHistoryScopeKey(
      get(drawingLayoutIdAtom),
      get(drawingChartIdAtom),
      get(symbolAtom),
    );
    const nextScope = drawingHistoryScopeKey(
      get(drawingLayoutIdAtom),
      pane.id,
      symbol,
    );
    if (!pane.initialized) {
      set(chartPanesAtom, updatePaneSelection(current, slot, { symbol, timeframe }));
    }
    set(activeChartSlotAtom, slot);
    set(setDrawingLayoutContextAtom, {
      layoutId: get(drawingLayoutIdAtom),
      chartId: pane.id,
    });
    if (symbol && symbol !== get(symbolAtom)) set(setSymbolAtom, symbol);
    if (timeframe !== get(timeframeAtom)) set(setTimeframeAtom, timeframe);
    drawingCommandManager.setScope(
      drawingHistoryScopeKey(get(drawingLayoutIdAtom), pane.id, symbol),
    );
    if (currentScope !== nextScope) set(crosshairAtom, null);
    projectCachedCandles(get, set, symbol, timeframe);
  },
);

export const setActivePaneTimeframeAtom = atom(
  null,
  (get, set, timeframe: Timeframe) => {
    // Commit the toolbar projection before any pane bookkeeping.
    //
    // This used to run after two early returns (slot not visible, or no pane
    // record yet). In a single-pane workspace the pane list can be empty, so
    // choosing an interval returned before the atom was written: the chart
    // header showed the new interval while `timeframeAtom` still held the old
    // one, and the candles never reloaded.
    if (timeframe !== get(timeframeAtom)) set(setTimeframeAtom, timeframe);

    const slot = get(activeChartSlotAtom);
    if (!visibleChartSlots(get(chartLayoutPresetAtom)).includes(slot)) return;
    const pane = get(chartPanesAtom).find((candidate) => candidate.slot === slot);
    if (!pane) return;
    const symbol = pane.symbol || get(symbolAtom);

    // Commit the pane-level command together with the projection above. The
    // workspace effect remains only as a compatibility bridge for legacy setters.
    const visible = new Set(visibleChartSlots(get(chartLayoutPresetAtom)));
    const current = get(chartPanesAtom);
    const updated = updatePaneSelection(current, slot, { symbol, timeframe });
    const propagated = updated.map((candidate) => {
      if (
        candidate.slot === slot ||
        !visible.has(candidate.slot) ||
        !candidate.initialized ||
        !get(chartSyncOptionsAtom).timeframe
      ) return candidate;
      return { ...candidate, timeframe };
    });
    set(
      chartPanesAtom,
      initializePanesForPreset(propagated, get(chartLayoutPresetAtom), slot),
    );
    projectCachedCandles(get, set, symbol, timeframe);
  },
);

function projectCachedCandles(
  get: Getter,
  set: Setter,
  symbol: string,
  timeframe: Timeframe,
) {
  const cached = get(marketCandleSeriesAtom(symbol, timeframe));
  if (cached.length === 0) return;
  set(candlesAtom, cached);
  set(loadingAtom, false);
}

export function isCurrentPaneProjection(
  captured: PaneProjectionSnapshot,
  current: PaneProjectionSnapshot,
) {
  return captured.slot === current.slot &&
    captured.symbol === current.symbol &&
    captured.timeframe === current.timeframe;
}
