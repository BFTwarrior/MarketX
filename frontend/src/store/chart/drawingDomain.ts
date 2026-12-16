"use client";

import { atom } from "jotai";
import { resolveCandleBarIntervalSeconds } from "@/components/chart/drawing/coordinates/drawingCoordinates";
import { type DrawingPatchUpdate } from "@/components/chart/drawing/history/CommandManager";
import { drawingSyncBinding } from "@/components/chart/drawing/persistence/drawingSyncScope";
import { applyDrawingTemplateStyle } from "@/components/chart/drawing/settings/drawingSettingsSchema";
import {
  type PositionDrawingCreationOptions,
  initializePositionDrawing,
  resolvePositionCreationTimeline,
} from "@/components/chart/drawing/tools/positionCreation";
import { buildOrderPrefillFromPositionDrawing } from "@/components/chart/drawing/tools/positionTradePrefill";
import { translate } from "@/i18n/localization";
import {
  activeToolAtom,
  candlesAtom,
  drawingToolPreferencesAtom,
  drawingsAtom,
  newDrawingSyncModeAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import { type AtomGet, type AtomSet, syncContext } from "@/store/chart/chartKernel";
import {
  latestMarketPrice,
  persistLocalDrawings,
  positionLotSymbolInfo,
  queueDrawingDelete,
  queueDrawingUpsert,
  syncPositionDrawingPrefill,
} from "@/store/chart/drawingPersistence";
import { applyDrawingBatchUpdates } from "@/store/drawingBatchUpdate";
import { appLanguageAtom } from "@/store/localeStore";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { pushToastAtom } from "@/store/toastStore";
import { setOrderPrefillAtom } from "@/store/tradeStore";
import { logAtom } from "@/store/uiStore";
import {
  type Drawing,
  type DrawingTemplate,
  styleFamily,
} from "@/types/drawing";
import { getDrawingToolPositionSide } from "@/types/drawingToolManifest";
import { TF_SECONDS } from "@/types/market";
import { uid } from "@/utils/id";

/**
 * Drawing creation, editing, z-order, selection, and style application.
 * Preference and template-persistence atoms live in focused modules and are
 * re-exported here to keep existing store imports stable.
 */

export {
  saveDrawingToolDefaultsAtom,
  selectEmojiPickerItemAtom,
  setActiveToolAtom,
  setDrawColorAtom,
  setDrawingMagnetEnabledAtom,
  setDrawingMagnetModeAtom,
  setDrawingSnapToIndicatorsAtom,
  setKeepDrawingModeAtom,
} from "./drawingPreferencesDomain";
export * from "./drawingSelectionDomain";
export { deleteTemplateAtom, saveTemplateAtom } from "./drawingTemplatesDomain";

export interface AddDrawingRequest {
  drawing: Drawing;
  positionCreation?: PositionDrawingCreationOptions;
}

export function isAddDrawingRequest(
  input: Drawing | AddDrawingRequest,
): input is AddDrawingRequest {
  return Object.prototype.hasOwnProperty.call(input, "drawing");
}

function preparePositionDrawing(
  get: AtomGet,
  set: AtomSet,
  drawing: Drawing,
  request: AddDrawingRequest | null,
): Drawing | null {
  // Long/Short position tools: a single click only gives the entry point.
  // Auto-expand to a TradingView-style 3-point box — points[0]=entry,
  // points[1]={rightEdgeTime, targetPrice}, points[2]={rightEdgeTime, stopPrice}
  // — so the profit/risk zones are immediately visible and draggable.
  const positionSide = getDrawingToolPositionSide(drawing.tool);
  if (!positionSide || drawing.points.length !== 1) return drawing;

  const candles = get(candlesAtom);
  // Width means 20 bars on the active chart. The last two samples may straddle
  // a market/session gap (or belong to a replay fixture), so their wall-clock
  // delta is not a reliable bar interval.
  const timeframeInterval = TF_SECONDS[get(timeframeAtom)];
  const observedInterval = candles.length >= 2
    ? candles[candles.length - 1].time - candles[candles.length - 2].time
    : 3600;
  const interval = resolveCandleBarIntervalSeconds(
    candles,
    timeframeInterval,
    observedInterval,
  );
  const symbol = get(symbolAtom);
  const symbolInfo = positionLotSymbolInfo(
    symbol,
    get(mt5SymbolInfoAtom)[symbol],
  );
  const requestedCreation = request?.positionCreation;
  const barCount = requestedCreation?.barCount ?? 20;
  const hasChartTimeline =
    Number.isFinite(requestedCreation?.entryTime) &&
    Number.isFinite(requestedCreation?.rightEdgeTime) &&
    Number(requestedCreation?.rightEdgeTime) > Number(requestedCreation?.entryTime);
  const timeline = hasChartTimeline
    ? {
        entryTime: Number(requestedCreation?.entryTime),
        rightEdgeTime: Number(requestedCreation?.rightEdgeTime),
      }
    : resolvePositionCreationTimeline(
        drawing.points[0].time,
        interval,
        barCount,
        candles,
      );
  const positionedDrawing = {
    ...drawing,
    points: [{ ...drawing.points[0], time: timeline.entryTime }],
  };
  const initialization = initializePositionDrawing(
    positionedDrawing,
    interval,
    symbolInfo.tickSize ?? symbolInfo.point,
    {
      ...requestedCreation,
      entryTime: timeline.entryTime,
      rightEdgeTime: timeline.rightEdgeTime,
    },
  );
  if (!initialization) return null;

  applyPositionDrawingPrefill(
    get,
    set,
    initialization.drawing,
    positionSide,
    latestMarketPrice(candles),
    symbolInfo,
  );
  return initialization.drawing;
}

function applyPositionDrawingPrefill(
  get: AtomGet,
  set: AtomSet,
  drawing: Drawing,
  side: "long" | "short",
  marketPrice: ReturnType<typeof latestMarketPrice>,
  symbolInfo: ReturnType<typeof positionLotSymbolInfo>,
): void {
  const prefill = buildOrderPrefillFromPositionDrawing(drawing, marketPrice, {
    symbolInfo,
  });
  if (!prefill) return;

  set(setOrderPrefillAtom, prefill);
  const language = get(appLanguageAtom);
  const sideLabel = translate(
    language,
    side === "long" ? "position.side.long" : "position.side.short",
  );
  set(pushToastAtom, {
    title: translate(language, "position.prefill.title", { side: sideLabel }),
    message: translate(language, "position.prefill.message"),
    variant: "info",
    duration: 7000,
  });
  set(
    logAtom,
    "info",
    `Trade ticket filled from ${side === "long" ? "Long" : "Short"} Position`,
  );
}

export const addDrawingAtom = atom(
  null,
  (_get, set, input: Drawing | AddDrawingRequest) => {
    let request: AddDrawingRequest | null = null;
    let d: Drawing;
    if (isAddDrawingRequest(input)) {
      request = input;
      d = input.drawing;
    } else {
      d = input;
    }
    const top = _get(drawingsAtom).reduce(
      (m, x) => Math.max(m, x.zIndex ?? 0),
      0,
    );
    const draft: Drawing = {
      visible: true,
      locked: false,
      zIndex: top + 1,
      ...d,
      id: d.id || uid("dw"),
      points: d.points ? d.points.map((p) => ({ ...p })) : [],
      clientRevision: (d.clientRevision ?? 0) + 1,
      sync: d.sync ?? drawingSyncBinding(_get(newDrawingSyncModeAtom), syncContext(_get)),
    };
    const drawing = preparePositionDrawing(_get, set, draft, request);
    if (!drawing) return;
    const drawings = [..._get(drawingsAtom), drawing];
    set(drawingsAtom, drawings);
    // Keep Drawing is a global creation preference. When disabled, retain the
    // established one-shot behavior and return to Cursor after placement.
    if (!_get(drawingToolPreferencesAtom).keepDrawing) set(activeToolAtom, "crosshair");
    set(selectedDrawingIdAtom, drawing.id);
    set(selectedDrawingIdsAtom, new Set([drawing.id]));
    const symbol = _get(symbolAtom);
    persistLocalDrawings(_get, symbol, drawings);
    queueDrawingUpsert(_get, set, symbol, drawing);
  },
);

export const updateDrawingAtom = atom(
  null,
  (_get, set, arg: { id: string; patch: Partial<Drawing> }) => {
    const { id, patch } = arg;
    let updatedDrawing: Drawing | null = null;
    const drawings = _get(drawingsAtom).map((d) => {
      if (d.id !== id) return d;
      updatedDrawing = {
        ...d,
        ...patch,
        clientRevision: (d.clientRevision ?? 0) + 1,
        updatedAt: Date.now(),
      };
      return updatedDrawing;
    });
    set(drawingsAtom, drawings);
    const symbol = _get(symbolAtom);
    persistLocalDrawings(_get, symbol, drawings);
    if (updatedDrawing) queueDrawingUpsert(_get, set, symbol, updatedDrawing);
    syncPositionDrawingPrefill(_get, set, id, patch, updatedDrawing);
  },
);

export const batchUpdateDrawingsAtom = atom(
  null,
  (_get, set, updates: readonly DrawingPatchUpdate[]) => {
    const result = applyDrawingBatchUpdates(_get(drawingsAtom), updates);
    if (result.updatedById.size === 0) return;

    set(drawingsAtom, result.drawings);
    const symbol = _get(symbolAtom);
    persistLocalDrawings(_get, symbol, result.drawings);

    // The sync queue coalesces by drawing id, so enqueue only each final value.
    const queued = new Set<string>();
    for (const { id } of updates) {
      if (queued.has(id)) continue;
      const drawing = result.updatedById.get(id);
      if (!drawing) continue;
      queued.add(id);
      queueDrawingUpsert(_get, set, symbol, drawing);
    }

    // Process in request order so selected/active ticket ownership follows the
    // same observable semantics as sequential singular updates.
    for (const { id, patch } of updates) {
      syncPositionDrawingPrefill(
        _get,
        set,
        id,
        patch,
        result.updatedById.get(id),
      );
    }
  },
);

export const removeDrawingAtom = atom(null, (_get, set, id: string) => {
  const symbol = _get(symbolAtom);
  const removed = _get(drawingsAtom).find((d) => d.id === id);
  const drawings = _get(drawingsAtom).filter((d) => d.id !== id);
  set(drawingsAtom, drawings);
  const selectedIds = new Set(_get(selectedDrawingIdsAtom));
  selectedIds.delete(id);
  set(selectedDrawingIdsAtom, selectedIds);
  set(selectedDrawingIdAtom, selectedIds.size === 1 ? [...selectedIds][0] : null);
  persistLocalDrawings(_get, symbol, drawings);
  if (removed) queueDrawingDelete(_get, set, symbol, removed);
});

export const duplicateDrawingAtom = atom(null, (_get, set, id: string) => {
  const src = _get(drawingsAtom).find((d) => d.id === id);
  if (!src) return;
  const top = _get(drawingsAtom).reduce(
    (m, x) => Math.max(m, x.zIndex ?? 0),
    0,
  );
  const copy: Drawing = {
    ...src,
    id: uid("dw"),
    serverRevision: undefined,
    clientRevision: 1,
    updatedAt: Date.now(),
    zIndex: top + 1,
    points: src.points.map((p) => ({ ...p })),
  };
  const drawings = [..._get(drawingsAtom), copy];
  set(drawingsAtom, drawings);
  set(selectedDrawingIdAtom, copy.id);
  set(selectedDrawingIdsAtom, new Set([copy.id]));
  const symbol = _get(symbolAtom);
  persistLocalDrawings(_get, symbol, drawings);
  queueDrawingUpsert(_get, set, symbol, copy);
});

export const bringToFrontAtom = atom(null, (_get, set, id: string) => {
  const top = _get(drawingsAtom).reduce(
    (m, x) => Math.max(m, x.zIndex ?? 0),
    0,
  );
  set(updateDrawingAtom, { id, patch: { zIndex: top + 1 } });
});

export const sendToBackAtom = atom(null, (_get, set, id: string) => {
  const bottom = _get(drawingsAtom).reduce(
    (m, x) => Math.min(m, x.zIndex ?? 0),
    0,
  );
  set(updateDrawingAtom, { id, patch: { zIndex: bottom - 1 } });
});

/** TV "Bring forward" — one step up in the z-order, not all the way. */
function moveDrawingOneLayer(
  get: AtomGet,
  set: AtomSet,
  id: string,
  direction: 1 | -1,
): void {
  const drawing = get(drawingsAtom).find((item) => item.id === id);
  if (!drawing) return;
  set(updateDrawingAtom, {
    id,
    patch: { zIndex: (drawing.zIndex ?? 0) + direction },
  });
}

export const bringForwardAtom = atom(null, (_get, set, id: string) => {
  moveDrawingOneLayer(_get, set, id, 1);
});

/** TV "Send backward" — one step down in the z-order. */
export const sendBackwardAtom = atom(null, (_get, set, id: string) => {
  moveDrawingOneLayer(_get, set, id, -1);
});

export const applyTemplateAtom = atom(
  null,
  (_get, set, arg: { id: string; template: DrawingTemplate }) => {
    const { id, template } = arg;
    const drawing = _get(drawingsAtom).find((candidate) => candidate.id === id);
    if (!drawing || template.family !== styleFamily(drawing.tool)) return;
    const patch = applyDrawingTemplateStyle(drawing.tool, template);
    set(updateDrawingAtom, { id, patch });
  },
);
