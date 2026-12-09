"use client";


import { atom } from "jotai";
import {
  CHART_TIME_ZONE_STORAGE_KEY,
  EXCHANGE_TIME_ZONE_ID,
} from "@/components/chart/chartTimeNavigation";
import { decodeDrawingTemplateList } from "@/components/chart/drawing/persistence/drawingCodec";
import {
  DEFAULT_DRAWING_CHART_ID,
  DEFAULT_DRAWING_LAYOUT_ID,
  DEFAULT_DRAWING_SYNC_MODE,
  DRAWING_SYNC_MODE_VERSION,
  drawingSyncBinding,
  drawingSyncMode,
  mergeDrawingSyncRegistry,
  resolveDrawingSyncModeSetting,
  selectDrawingsForSyncContext,
} from "@/components/chart/drawing/persistence/drawingSyncScope";
import {
  EMPTY_DRAWING_TOOL_PREFERENCES,
  decodeDrawingToolPreferences,
} from "@/components/chart/drawing/settings/drawingToolPreferences";
import {
  mergeIndicatorLayoutRegistry,
  rebindIndicatorsToLayout,
  scopeLegacyIndicatorsToChart,
  selectIndicatorsForLayout,
} from "@/components/chart/indicators/indicatorChartScope";
import {
  BackendDrawingTemplate,
  listDrawings,
} from "@/services/api/resources/drawingsApi";
import { type BackendIndicatorPreset } from "@/services/api/resources/indicatorsApi";
import {
  BackendPineScript,
  backendPineScriptToLocal,
} from "@/services/api/resources/pineScriptsApi";
import {
  normalizeChartSymbol,
  resolveCurrentChartSymbol,
} from "@/services/chartSettingsPersistence";
import { DEFAULT_PINE_SOURCE } from "@/services/pineRuntimeTypes";
import { localStore } from "@/services/storage";
import { backendSessionAtom } from "@/store/authStore";
import {
  activeToolAtom,
  candlesAtom,
  chartTimeZoneAtom,
  crosshairAtom,
  drawColorAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  drawingTemplatesAtom,
  drawingToolPreferencesAtom,
  drawingsAtom,
  editingIndicatorIdAtom,
  indicatorsAtom,
  loadingAtom,
  newDrawingSyncModeAtom,
  pineEditorScriptIdAtom,
  pineEditorSourceAtom,
  pineEditorTitleAtom,
  pineScriptsAtom,
  resolvedChartTimeZoneAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import {
  CURRENT_SYMBOL_KEY,
  CURRENT_SYMBOL_PENDING_KEY,
  DRAWING_SYNC_MODE_KEY,
  DRAWING_SYNC_MODE_VERSION_KEY,
  DRAWING_TOOL_PREFERENCES_KEY,
  PINE_SCRIPTS_KEY,
  TEMPLATES_KEY,
  apiMessage,
  cancelPendingChartSettingsSync,
  clearIndicatorSyncQueue,
  commitIndicators,
  commitPineScripts,
  drawingsKey,
  indicatorContext,
  queueChartSettings,
  syncContext,
} from "@/store/chart/chartKernel";
import { editingDrawingIdAtom } from "@/store/chart/drawingDomain";
import {
  backendDrawingToLocal,
  backendTemplateToLocal,
  bindDrawingQueueContext,
  clearLocalChartWorkspace,
  decodeDrawingsAtBoundary,
  drawingLoadGuard,
  drawingSyncQueue,
  ensureDrawingOutboxHydrated,
  persistDrawingRegistry,
  persistLocalDrawings,
  queueDrawingDelete,
  queueDrawingUpsert,
  readDrawingRegistry,
} from "@/store/chart/drawingPersistence";
import { backendIndicatorToLocal } from "@/store/chart/indicatorDomain";
import { isRecord } from "@/utils/isRecord";
import {
  normalizeChartTimeZone,
  readStoredChartTimeZone,
} from "@/store/chart/symbolDomain";
import { orderPrefillAtom } from "@/store/tradeStore";
import { logAtom } from "@/store/uiStore";
import {
  type Drawing,
  type DrawingSyncMode,
} from "@/types/drawing";
import {
  type CustomIndicatorScript,
  type IndicatorConfig,
} from "@/types/indicators";
import { type Timeframe } from "@/types/market";

/**
 * The chart workspace lifecycle: hydration from storage, adopting a layout
 * context, applying server-delivered state (drawings, indicators, settings,
 * saved layouts, Pine scripts), and resetting to defaults.
 *
 * This is the layer that knows about *both* storage and every domain, so it is
 * deliberately the only place that wires them together. Domain modules must not
 * import it — the dependency arrow points here, not back.
 *
 * `chartStore.ts` keeps only the public facade: derived read atoms plus the
 * `useChartStore` compatibility hook.
 */

export const persistChartWorkspaceLayoutAtom = atom(
  null,
  (get, set, workspaceLayout: unknown) => {
    queueChartSettings(get, set, { workspaceLayout });
  },
);

export const setDrawingLayoutContextAtom = atom(
  null,
  (_get, set, context: { layoutId: string; chartId?: string }) => {
    const layoutId = context.layoutId || DEFAULT_DRAWING_LAYOUT_ID;
    const chartId = context.chartId || DEFAULT_DRAWING_CHART_ID;
    const symbol = _get(symbolAtom);
    const registry = mergeDrawingSyncRegistry(
      readDrawingRegistry(symbol),
      _get(drawingsAtom),
      syncContext(_get, symbol),
    );
    set(drawingLayoutIdAtom, layoutId);
    set(drawingChartIdAtom, chartId);
    set(
      drawingsAtom,
      selectDrawingsForSyncContext(registry, { symbol, layoutId, chartId }),
    );
    set(selectedDrawingIdAtom, null);
    set(selectedDrawingIdsAtom, new Set());
    if (symbol && _get(backendSessionAtom)) {
      void set(loadDrawingsForSymbolAtom, symbol);
    }
  },
);

export const adoptDrawingLayoutContextAtom = atom(
  null,
  (_get, set, context: { layoutId: string; chartId?: string }) => {
    const previousLayoutId = _get(drawingLayoutIdAtom);
    const layoutId = context.layoutId || DEFAULT_DRAWING_LAYOUT_ID;
    const chartId = context.chartId || DEFAULT_DRAWING_CHART_ID;
    const reboundIndicators = rebindIndicatorsToLayout(
      selectIndicatorsForLayout(_get(indicatorsAtom), previousLayoutId),
      { layoutId, chartId },
    );
    const indicatorRegistry = mergeIndicatorLayoutRegistry(
      _get(indicatorsAtom),
      reboundIndicators,
      previousLayoutId,
    );
    set(drawingLayoutIdAtom, layoutId);
    set(drawingChartIdAtom, chartId);
    const nextContext = { symbol: _get(symbolAtom), layoutId, chartId };
    const changed: Drawing[] = [];
    const drawings = _get(drawingsAtom).map((drawing) => {
      const mode = drawingSyncMode(drawing);
      if (mode === "global") return drawing;
      const next = {
        ...drawing,
        sync: drawingSyncBinding(mode, nextContext),
        clientRevision: (drawing.clientRevision ?? 0) + 1,
      };
      changed.push(next);
      return next;
    });
    set(drawingsAtom, drawings);
    commitIndicators(_get, set, indicatorRegistry);
    persistLocalDrawings(_get, nextContext.symbol, drawings);
    for (const drawing of changed) {
      queueDrawingUpsert(_get, set, nextContext.symbol, drawing);
    }
  },
);

export const setNewDrawingSyncModeAtom = atom(
  null,
  (_get, set, mode: DrawingSyncMode) => {
    set(newDrawingSyncModeAtom, mode);
    localStore.set(DRAWING_SYNC_MODE_KEY, mode);
    localStore.set(DRAWING_SYNC_MODE_VERSION_KEY, DRAWING_SYNC_MODE_VERSION);
    queueChartSettings(_get, set, {
      drawingSyncMode: mode,
      drawingSyncModeVersion: DRAWING_SYNC_MODE_VERSION,
    });
  },
);

export const loadDrawingsForSymbolAtom = atom(
  null,
  async (_get, set, symbol: string) => {
    if (!symbol || !_get(backendSessionAtom)) return;
    const loadToken = drawingLoadGuard.begin(symbol);
    bindDrawingQueueContext({ get: _get, set });
    ensureDrawingOutboxHydrated();
    try {
      const local = decodeDrawingsAtBoundary(
        symbol,
        localStore.get<unknown>(drawingsKey(symbol), []),
        "local",
      );
      const rows = await listDrawings(symbol);
      if (!drawingLoadGuard.isCurrent(loadToken, _get(symbolAtom))) return;
      const remote = decodeDrawingsAtBoundary(
        symbol,
        rows.map(backendDrawingToLocal),
        "backend",
      );
      const remoteByID = new Map(remote.map((drawing) => [drawing.id, drawing]));
      for (const drawing of local) {
        const server = remoteByID.get(drawing.id);
        if (!server || (drawing.clientRevision ?? 0) > (server.clientRevision ?? 0)) {
          remoteByID.set(drawing.id, drawing);
          queueDrawingUpsert(_get, set, symbol, drawing);
        }
      }
      const registry = [...remoteByID.values()];
      const drawings = selectDrawingsForSyncContext(registry, syncContext(_get, symbol));
      set(drawingsAtom, drawings);
      persistDrawingRegistry(symbol, registry);
    } catch (error) {
      set(logAtom, "warn", `Drawings loaded from local cache: ${apiMessage(error)}`);
    } finally {
      drawingSyncQueue.resume();
    }
  },
);

export const loadActiveSymbolDrawingsAtom = atom(null, (_get, set) => {
  const symbol = _get(symbolAtom);
  if (symbol) void set(loadDrawingsForSymbolAtom, symbol);
});

export const applyRemoteDrawingTemplatesAtom = atom(
  null,
  (_get, set, rows: BackendDrawingTemplate[]) => {
    const templates = decodeDrawingTemplateList(rows.map(backendTemplateToLocal));
    set(drawingTemplatesAtom, templates);
    localStore.set(TEMPLATES_KEY, templates);
  },
);

export const applyRemoteIndicatorsAtom = atom(
  null,
  (_get, set, rows: BackendIndicatorPreset[]) => {
    clearIndicatorSyncQueue();
    const indicators = scopeLegacyIndicatorsToChart(
      rows.map(backendIndicatorToLocal),
      indicatorContext(_get),
    );
    set(indicatorsAtom, indicators);
    localStore.set("indicators", indicators);
  },
);

export const applyRemoteChartSettingsAtom = atom(
  null,
  (_get, set, payload: unknown) => {
    cancelPendingChartSettingsSync();
    const settings = isRecord(payload) ? payload : {};
    const remoteSymbol = normalizeChartSymbol(settings.symbol) || "EURUSD";
    const localSymbol = normalizeChartSymbol(
      localStore.get<unknown>(CURRENT_SYMBOL_KEY, ""),
    );
    const symbolWritePending = localStore.get<boolean>(
      CURRENT_SYMBOL_PENDING_KEY,
      false,
    );
    const symbol = resolveCurrentChartSymbol({
      remote: remoteSymbol,
      local: localSymbol,
      localWritePending: symbolWritePending,
    });
    const timeZone = normalizeChartTimeZone(settings.timeZone);
    const drawingToolPreferences = decodeDrawingToolPreferences(
      settings.drawingToolPreferences,
    );
    const {
      mode: drawingSyncMode,
      needsMigration: drawingSyncModeNeedsMigration,
    } = resolveDrawingSyncModeSetting(
      settings.drawingSyncMode,
      settings.drawingSyncModeVersion,
    );

    if (symbol !== _get(symbolAtom)) {
      drawingLoadGuard.cancel();
      set(symbolAtom, symbol);
      set(candlesAtom, []);
      set(loadingAtom, true);
      const registry = decodeDrawingsAtBoundary(
        symbol,
        localStore.get<unknown>(drawingsKey(symbol), []),
        "local",
      );
      set(
        drawingsAtom,
        selectDrawingsForSyncContext(registry, syncContext(_get, symbol)),
      );
      void set(loadDrawingsForSymbolAtom, symbol);
      set(selectedDrawingIdAtom, null);
      set(selectedDrawingIdsAtom, new Set());
    }
    set(chartTimeZoneAtom, timeZone);
    set(
      resolvedChartTimeZoneAtom,
      timeZone === EXCHANGE_TIME_ZONE_ID ? "UTC" : timeZone,
    );
    set(drawingToolPreferencesAtom, drawingToolPreferences);
    set(newDrawingSyncModeAtom, drawingSyncMode);
    localStore.set(CURRENT_SYMBOL_KEY, symbol);
    localStore.set(CHART_TIME_ZONE_STORAGE_KEY, timeZone);
    localStore.set(DRAWING_TOOL_PREFERENCES_KEY, drawingToolPreferences);
    localStore.set(DRAWING_SYNC_MODE_KEY, drawingSyncMode);
    localStore.set(DRAWING_SYNC_MODE_VERSION_KEY, DRAWING_SYNC_MODE_VERSION);
    if (drawingSyncModeNeedsMigration) {
      queueChartSettings(_get, set, {
        drawingSyncMode,
        drawingSyncModeVersion: DRAWING_SYNC_MODE_VERSION,
      });
    }
    if (symbolWritePending && symbol === remoteSymbol) {
      localStore.remove(CURRENT_SYMBOL_PENDING_KEY);
    } else if (symbolWritePending) {
      queueChartSettings(_get, set, { symbol });
    }
  },
);

export const applySavedChartLayoutAtom = atom(
  null,
  (
    get,
    set,
    snapshot: {
      symbol?: string;
      timeframe?: Timeframe;
      drawings: Drawing[];
      indicators: IndicatorConfig[];
      persistSymbol?: boolean;
    },
  ) => {
    const symbol = normalizeChartSymbol(snapshot.symbol) || get(symbolAtom);
    const timeframe = snapshot.timeframe ?? get(timeframeAtom);
    const marketChanged = symbol !== get(symbolAtom) || timeframe !== get(timeframeAtom);
    set(symbolAtom, symbol);
    if (snapshot.persistSymbol !== false) {
      localStore.set(CURRENT_SYMBOL_KEY, symbol);
      if (get(backendSessionAtom)) {
        localStore.set(CURRENT_SYMBOL_PENDING_KEY, true);
      }
      queueChartSettings(get, set, { symbol });
    }
    set(timeframeAtom, timeframe);
    const snapshotDrawings = decodeDrawingsAtBoundary(symbol, snapshot.drawings ?? [], "layout");
    const context = syncContext(get, symbol);
    const localGlobal = readDrawingRegistry(symbol).filter(
      (drawing) => !drawing.sync || drawing.sync.mode === "global",
    );
    const byId = new Map(snapshotDrawings.map((drawing) => [drawing.id, drawing]));
    for (const drawing of localGlobal) byId.set(drawing.id, drawing);
    const drawings = selectDrawingsForSyncContext([...byId.values()], context);
    const layoutIndicators = scopeLegacyIndicatorsToChart(
      snapshot.indicators ?? [],
      indicatorContext(get),
    );
    const indicatorRegistry = mergeIndicatorLayoutRegistry(
      get(indicatorsAtom),
      layoutIndicators,
      context.layoutId,
    );
    set(drawingsAtom, structuredClone(drawings));
    set(indicatorsAtom, structuredClone(indicatorRegistry));
    persistLocalDrawings(get, symbol, drawings);
    localStore.set("indicators", indicatorRegistry);
    set(selectedDrawingIdAtom, null);
    set(selectedDrawingIdsAtom, new Set());
    set(editingIndicatorIdAtom, null);
    if (marketChanged) {
      set(candlesAtom, []);
      set(loadingAtom, true);
    }
  },
);

export const applyRemotePineScriptsAtom = atom(
  null,
  (_get, set, rows: BackendPineScript[]) => {
    commitPineScripts(set, rows.map(backendPineScriptToLocal));
  },
);

export const hydrateAtom = atom(null, (_get, set) => {
  const storedSymbol = normalizeChartSymbol(
    localStore.get<unknown>(CURRENT_SYMBOL_KEY, ""),
  );
  if (storedSymbol && storedSymbol !== _get(symbolAtom)) {
    set(symbolAtom, storedSymbol);
    set(candlesAtom, []);
    set(loadingAtom, true);
  }
  const symbol = _get(symbolAtom);
  const registry = decodeDrawingsAtBoundary(
    symbol,
    localStore.get<unknown>(drawingsKey(symbol), []),
    "local",
  );
  set(
    drawingsAtom,
    selectDrawingsForSyncContext(registry, syncContext(_get, symbol)),
  );
  const indicators = scopeLegacyIndicatorsToChart(
    localStore.get<IndicatorConfig[]>("indicators", []),
    indicatorContext(_get),
  );
  set(indicatorsAtom, indicators);
  localStore.set("indicators", indicators);
  set(
    pineScriptsAtom,
    localStore.get<CustomIndicatorScript[]>(PINE_SCRIPTS_KEY, []),
  );
  set(
    drawingTemplatesAtom,
    decodeDrawingTemplateList(localStore.get<unknown>(TEMPLATES_KEY, [])),
  );
  set(
    drawingToolPreferencesAtom,
    decodeDrawingToolPreferences(
      localStore.get<unknown>(DRAWING_TOOL_PREFERENCES_KEY, null),
    ),
  );
  const storedTimeZone = readStoredChartTimeZone();
  set(chartTimeZoneAtom, storedTimeZone);
  set(
    resolvedChartTimeZoneAtom,
    storedTimeZone === EXCHANGE_TIME_ZONE_ID ? "UTC" : storedTimeZone,
  );
  const { mode: syncMode } = resolveDrawingSyncModeSetting(
    localStore.get<unknown>(DRAWING_SYNC_MODE_KEY, DEFAULT_DRAWING_SYNC_MODE),
    localStore.get<unknown>(DRAWING_SYNC_MODE_VERSION_KEY, 0),
  );
  set(
    newDrawingSyncModeAtom,
    syncMode,
  );
  localStore.set(DRAWING_SYNC_MODE_KEY, syncMode);
  localStore.set(DRAWING_SYNC_MODE_VERSION_KEY, DRAWING_SYNC_MODE_VERSION);
});

export const resetChartWorkspaceToDefaultsAtom = atom(
  null,
  (_get, set, options?: { clearLocal?: boolean }) => {
    cancelPendingChartSettingsSync();
    const symbol = _get(symbolAtom);
    for (const drawing of _get(drawingsAtom)) {
      queueDrawingDelete(_get, set, symbol, drawing);
    }
    drawingSyncQueue.preserveAndCancel();
    clearIndicatorSyncQueue();

    set(drawingsAtom, []);
    set(drawingTemplatesAtom, []);
    set(indicatorsAtom, []);
    set(pineScriptsAtom, []);
    set(pineEditorScriptIdAtom, null);
    set(pineEditorTitleAtom, "Untitled script");
    set(pineEditorSourceAtom, DEFAULT_PINE_SOURCE);
    set(activeToolAtom, "crosshair");
    set(drawColorAtom, "#2962ff");
    set(chartTimeZoneAtom, EXCHANGE_TIME_ZONE_ID);
    set(resolvedChartTimeZoneAtom, "UTC");
    set(drawingToolPreferencesAtom, structuredClone(EMPTY_DRAWING_TOOL_PREFERENCES));
    set(newDrawingSyncModeAtom, DEFAULT_DRAWING_SYNC_MODE);
    set(selectedDrawingIdAtom, null);
    set(selectedDrawingIdsAtom, new Set());
    set(editingIndicatorIdAtom, null);
    set(editingDrawingIdAtom, null);
    set(crosshairAtom, null);
    set(orderPrefillAtom, null);
    if (options?.clearLocal !== false) clearLocalChartWorkspace();
  },
);
