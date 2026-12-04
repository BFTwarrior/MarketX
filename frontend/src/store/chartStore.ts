"use client";
import { atom, getDefaultStore } from "jotai";
import { useAtomValue } from "jotai";
import { localStore } from "@/services/storage";
import { patchSettings } from "@/services/api/resources/settingsApi";
import {
  normalizeChartSymbol,
} from "@/services/chartSettingsPersistence";
import {
} from "@/services/api/resources/indicatorsApi";
import {
} from "@/services/indicatorDefinitions";
import {
} from "@/components/chart/drawing/persistence/drawingCodec";
import {
  selectIndicatorsForChart,
} from "@/components/chart/indicators/indicatorChartScope";

export type { DrawingPatchUpdate } from "./drawingBatchUpdate";

// The primitive state layer lives in its own module; re-exported here so every
// existing `@/store/chartStore` import keeps working unchanged.
import {
  symbolAtom,
  timeframeAtom,
  chartTimeZoneAtom,
  candlesAtom,
  loadingAtom,
  drawingsAtom,
  newDrawingSyncModeAtom,
  indicatorsAtom,
  pineScriptsAtom,
  pineEditorScriptIdAtom,
  pineEditorTitleAtom,
  pineEditorSourceAtom,
  activeToolAtom,
  drawColorAtom,
  drawingToolPreferencesAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  editingIndicatorIdAtom,
  crosshairAtom,
} from "./chart/chartAtoms";
export * from "./chart/chartAtoms";
import {
  CURRENT_SYMBOL_KEY,
  CURRENT_SYMBOL_PENDING_KEY,
  indicatorContext,
  flushChartSettingsSync,
} from "./chart/chartKernel";

import {
  ensureDrawingOutboxHydrated,
  drawingSyncQueue,
} from "./chart/drawingPersistence";
export { getCachedDrawingsForContext } from "./chart/drawingPersistence";


// Moved to its own module; re-exported here so every existing
// `@/store/chartStore` import keeps working unchanged.
export {
  setActiveToolAtom,
  setDrawColorAtom,
  setKeepDrawingModeAtom,
  setDrawingMagnetEnabledAtom,
  setDrawingMagnetModeAtom,
  setDrawingSnapToIndicatorsAtom,
  selectEmojiPickerItemAtom,
  saveDrawingToolDefaultsAtom,
  addDrawingAtom,
  updateDrawingAtom,
  batchUpdateDrawingsAtom,
  removeDrawingAtom,
  duplicateDrawingAtom,
  bringToFrontAtom,
  sendToBackAtom,
  bringForwardAtom,
  sendBackwardAtom,
  selectDrawingAtom,
  toggleSelectDrawingAtom,
  setSelectedDrawingIdsAtom,
  selectAllAtom,
  editingDrawingIdAtom,
  setEditingDrawingAtom,
  saveTemplateAtom,
  applyTemplateAtom,
  deleteTemplateAtom,
} from "./chart/drawingDomain";
export type { AddDrawingRequest } from "./chart/drawingDomain";


// Style templates are GLOBAL (not per-symbol) — a trendline preset applies on
// any chart, mirroring TradingView's template list.



// symbolDomain.ts — re-exported so every existing
// `@/store/chartStore` import keeps working unchanged.
export {
  setSymbolAtom,
  setTimeframeAtom,
  setChartTimeZoneAtom,
  setCandlesAtom,
  setLoadingAtom,
} from "./chart/symbolDomain";


// indicatorDomain.ts — re-exported so every existing
// `@/store/chartStore` import keeps working unchanged.
export {
  addIndicatorAtom,
  toggleIndicatorAtom,
  updateIndicatorAtom,
  removeIndicatorAtom,
  clearIndicatorsAtom,
  applyIndicatorTemplateAtom,
  setCrosshairAtom,
  setEditingIndicatorAtom,
} from "./chart/indicatorDomain";

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    void flushChartSettingsSync();
    ensureDrawingOutboxHydrated();
    drawingSyncQueue.preserveAndCancel();
  });
  /**
   * Restart the drawing upload queue when the page comes back from bfcache.
   *
   * `pagehide` cancels the queue timer, which is correct — the page is going
   * away and a pending timer would fire into a frozen document. But a bfcache
   * restore is not a reload: no module re-evaluation, no hydrate, no load path.
   * Without this listener the cancelled timer is never rescheduled, so drawings
   * queued before the navigation sit in the outbox and are never sent until the
   * user happens to switch symbols (the only other caller of `resume()`).
   *
   * Safe on a normal load too: `resume()` returns early when the queue is empty,
   * and on first load the hydrate path already handles anything left over.
   */
  window.addEventListener("pageshow", () => {
    drawingSyncQueue.resume();
  });
}


// ---------------------------------------------------------------------------
// Primitive atoms (one per state field)
// ---------------------------------------------------------------------------

/** Resolved IANA zone used by chart labels and every notification channel. */
/** Active-pane projection of the account-wide indicator preset registry. */

// workspaceDomain — re-exported so every existing
// `@/store/chartStore` import keeps working unchanged.
export {
  persistChartWorkspaceLayoutAtom,
  setDrawingLayoutContextAtom,
  adoptDrawingLayoutContextAtom,
  setNewDrawingSyncModeAtom,
  loadDrawingsForSymbolAtom,
  loadActiveSymbolDrawingsAtom,
  applyRemoteDrawingTemplatesAtom,
  applyRemoteIndicatorsAtom,
  applyRemoteChartSettingsAtom,
  applySavedChartLayoutAtom,
  applyRemotePineScriptsAtom,
  hydrateAtom,
  resetChartWorkspaceToDefaultsAtom,
} from "./chart/workspaceDomain";

export const activeIndicatorsAtom = atom((get) =>
  selectIndicatorsForChart(get(indicatorsAtom), indicatorContext(get)),
);

// Applies the opaque chart slice stored inside a Phase 12 layout. This is a
// view restore, so it deliberately does not rewrite the standalone drawing and
// indicator resources on the backend.
// ---------------------------------------------------------------------------
// Write atoms (actions) that read / modify multiple atoms
// ---------------------------------------------------------------------------

/**
 * Publish and persist several drawing changes as one atomic collection write.
 * Each updated drawing still advances its client revision and enters the sync
 * queue, matching updateDrawingAtom without exposing intermediate states.
 */
// The Pine-script domain lives in its own module; re-exported here so every
// existing `@/store/chartStore` import keeps working unchanged.
export {
  newPineScriptAtom,
  loadPineScriptAtom,
  savePineScriptAtom,
  addCustomIndicatorFromScriptAtom,
  addCustomIndicatorFromSourceAtom,
  deletePineScriptAtom,
  togglePineFavoriteAtom,
} from "./chart/pineDomain";

/** Drawing currently open in a settings dialog (e.g. position tool). */
// ---------------------------------------------------------------------------
// Drawing style templates (global, style-only presets)
// ---------------------------------------------------------------------------

/** Save the selected drawing's style as a named, family-scoped template. */
/** Apply a saved template's style subset to a drawing (never points/id). */
// ---------------------------------------------------------------------------
// Derived read-only atom (for compatibility / getChartState)
// ---------------------------------------------------------------------------

export const chartStateAtom = atom((get) => ({
  symbol: get(symbolAtom),
  timeframe: get(timeframeAtom),
  timeZone: get(chartTimeZoneAtom),
  candles: get(candlesAtom),
  loading: get(loadingAtom),
  drawings: get(drawingsAtom),
  indicators: get(activeIndicatorsAtom),
  pineScripts: get(pineScriptsAtom),
  pineEditorScriptId: get(pineEditorScriptIdAtom),
  pineEditorTitle: get(pineEditorTitleAtom),
  pineEditorSource: get(pineEditorSourceAtom),
  activeTool: get(activeToolAtom),
  drawColor: get(drawColorAtom),
  drawingToolPreferences: get(drawingToolPreferencesAtom),
  drawingSyncMode: get(newDrawingSyncModeAtom),
  selectedDrawingId: get(selectedDrawingIdAtom),
  selectedDrawingIds: get(selectedDrawingIdsAtom),
  editingIndicatorId: get(editingIndicatorIdAtom),
  crosshair: get(crosshairAtom),
}));

// ---------------------------------------------------------------------------
// Non-React helper
// ---------------------------------------------------------------------------

export function getChartState() {
  return getDefaultStore().get(chartStateAtom);
}

/** Flush the latest chart preference while the authenticated session still exists. */
export async function flushChartSettings(): Promise<void> {
  await flushChartSettingsSync();
  const symbolPending = localStore.get<boolean>(
    CURRENT_SYMBOL_PENDING_KEY,
    false,
  );
  const symbol = normalizeChartSymbol(
    localStore.get<unknown>(CURRENT_SYMBOL_KEY, ""),
  );
  if (!symbolPending || !symbol) return;

  // The generic queue reports errors through its callback so normal controls
  // remain non-blocking. Sign-out is a durability boundary: issue one final
  // idempotent write that can reject before the backend session is destroyed.
  await patchSettings({ chart: { symbol } });
  localStore.remove(CURRENT_SYMBOL_PENDING_KEY);
}

// ---------------------------------------------------------------------------
// Compatibility hook (state reading only)
// ---------------------------------------------------------------------------

type ChartStateSnapshot = ReturnType<typeof getChartState>;

export function useChartStore(): ChartStateSnapshot;
export function useChartStore<T>(selector: (state: ChartStateSnapshot) => T): T;
export function useChartStore<T = ChartStateSnapshot>(
  selector?: (state: ChartStateSnapshot) => T,
): T {
  const state = useAtomValue(chartStateAtom);
  return (selector ? selector(state) : state) as T;
}
