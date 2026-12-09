"use client";

import { atom } from "jotai";
import { resolveCandleBarIntervalSeconds } from "@/components/chart/drawing/coordinates/drawingCoordinates";
import { type DrawingPatchUpdate } from "@/components/chart/drawing/history/CommandManager";
import { drawingSyncBinding } from "@/components/chart/drawing/persistence/drawingSyncScope";
import {
  applyDrawingTemplateStyle,
  pickDrawingTemplateStyle,
} from "@/components/chart/drawing/settings/drawingSettingsSchema";
import {
  type DrawingMagnetMode,
  type DrawingToolPreferences,
  pickDrawingToolDefaults,
} from "@/components/chart/drawing/settings/drawingToolPreferences";
import {
  type PositionDrawingCreationOptions,
  initializePositionDrawing,
  resolvePositionCreationTimeline,
} from "@/components/chart/drawing/tools/positionCreation";
import { buildOrderPrefillFromPositionDrawing } from "@/components/chart/drawing/tools/positionTradePrefill";
import { translate } from "@/i18n/localization";
import {
  deleteDrawingTemplate,
  saveDrawingTemplate,
} from "@/services/api/resources/drawingsApi";
import { localStore } from "@/services/storage";
import { backendSessionAtom } from "@/store/authStore";
import {
  activeToolAtom,
  candlesAtom,
  drawColorAtom,
  drawingTemplatesAtom,
  drawingToolPreferencesAtom,
  drawingsAtom,
  newDrawingSyncModeAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import {
  type AtomGet,
  type AtomSet,
  DRAWING_TOOL_PREFERENCES_KEY,
  TEMPLATES_KEY,
  apiMessage,
  queueChartSettings,
  syncContext,
} from "@/store/chart/chartKernel";
import {
  backendTemplateToLocal,
  isPositionDrawing,
  latestMarketPrice,
  localTemplateToBackend,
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
import {
  type DrawingTool,
  getDrawingToolManifestEntry,
  getDrawingToolPositionSide,
} from "@/types/drawingToolManifest";
import {
  type EmojiPickerSelection,
  normalizeEmojiRecents,
  pushEmojiRecent,
} from "@/types/emojiCatalog";
import { TF_SECONDS } from "@/types/market";
import { uid } from "@/utils/id";

/**
 * The drawing domain's logic layer: tool selection, tool preferences, drawing
 * CRUD, z-order, selection, and style templates.
 *
 * Split out of `chartStore.ts` so the drawing rules are readable in one place,
 * separate from the persistence plumbing in `drawingPersistence.ts` and from the
 * workspace/hydration lifecycle that still lives in `chartStore.ts`.
 *
 * Rule for future work: no direct localStorage or API calls here — go through
 * `drawingPersistence.ts` or `chartKernel.ts` so the data layer stays the only
 * thing that talks to storage.
 */

function commitDrawingToolPreferences(
  get: AtomGet,
  set: AtomSet,
  preferences: DrawingToolPreferences,
): void {
  set(drawingToolPreferencesAtom, preferences);
  localStore.set(DRAWING_TOOL_PREFERENCES_KEY, preferences);
  queueChartSettings(get, set, { drawingToolPreferences: preferences });
}

export const setActiveToolAtom = atom(null, (_get, set, t: DrawingTool) => {
  set(activeToolAtom, t);
});

export const setDrawColorAtom = atom(null, (_get, set, c: string) => {
  set(drawColorAtom, c);
});

export const setKeepDrawingModeAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = { ..._get(drawingToolPreferencesAtom), keepDrawing: enabled };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingMagnetEnabledAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = { ..._get(drawingToolPreferencesAtom), magnetEnabled: enabled };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingMagnetModeAtom = atom(null, (_get, set, mode: DrawingMagnetMode) => {
  const next = {
    ..._get(drawingToolPreferencesAtom),
    magnetEnabled: true,
    magnetMode: mode,
  };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingSnapToIndicatorsAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = {
    ..._get(drawingToolPreferencesAtom),
    snapToIndicators: enabled,
  };
  commitDrawingToolPreferences(_get, set, next);
});

export const selectEmojiPickerItemAtom = atom(
  null,
  (_get, set, requested: EmojiPickerSelection) => {
    const selection = normalizeEmojiRecents([requested])[0];
    if (!selection) return;
    const current = _get(drawingToolPreferencesAtom);
    const next: DrawingToolPreferences = {
      ...current,
      toolDefaults: {
        ...current.toolDefaults,
        emoji: {
          ...current.toolDefaults.emoji,
          text: selection.value,
        },
      },
      emojiSelection: selection,
      emojiRecents: pushEmojiRecent(current.emojiRecents, selection),
    };
    commitDrawingToolPreferences(_get, set, next);
  },
);

export const saveDrawingToolDefaultsAtom = atom(null, (_get, set, drawing: Drawing) => {
  const definition = getDrawingToolManifestEntry(drawing.tool);
  if (!definition.persistent) return;
  const current = _get(drawingToolPreferencesAtom);
  const next: DrawingToolPreferences = {
    ...current,
    toolDefaults: {
      ...current.toolDefaults,
      [drawing.tool]: pickDrawingToolDefaults(drawing),
    },
  };
  commitDrawingToolPreferences(_get, set, next);
});

export interface AddDrawingRequest {
  drawing: Drawing;
  positionCreation?: PositionDrawingCreationOptions;
}

export function isAddDrawingRequest(
  input: Drawing | AddDrawingRequest,
): input is AddDrawingRequest {
  return Object.prototype.hasOwnProperty.call(input, "drawing");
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
  let drawing: Drawing = {
    visible: true,
    locked: false,
    zIndex: top + 1,
    ...d,
    id: d.id || uid("dw"),
    points: d.points ? d.points.map((p) => ({ ...p })) : [],
    clientRevision: (d.clientRevision ?? 0) + 1,
    sync: d.sync ?? drawingSyncBinding(_get(newDrawingSyncModeAtom), syncContext(_get)),
  };
  // Long/Short position tools: a single click only gives the entry point.
  // Auto-expand to a TradingView-style 3-point box — points[0]=entry,
  // points[1]={rightEdgeTime, targetPrice}, points[2]={rightEdgeTime, stopPrice}
  // — so the profit/risk zones are immediately visible and draggable.
  const positionSide = getDrawingToolPositionSide(drawing.tool);
  if (positionSide && drawing.points.length === 1) {
    const candles = _get(candlesAtom);
    // Width means 20 bars on the active chart. The last two samples may straddle
    // a market/session gap (or belong to a replay fixture), so their wall-clock
    // delta is not a reliable bar interval.
    const timeframeInterval = TF_SECONDS[_get(timeframeAtom)];
    const observedInterval = candles.length >= 2
      ? candles[candles.length - 1].time - candles[candles.length - 2].time
      : 3600;
    const interval = resolveCandleBarIntervalSeconds(
      candles,
      timeframeInterval,
      observedInterval,
    );
    const symbol = _get(symbolAtom);
    const symbolInfo = positionLotSymbolInfo(
      symbol,
      _get(mt5SymbolInfoAtom)[symbol],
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
    drawing = {
      ...drawing,
      points: [{ ...drawing.points[0], time: timeline.entryTime }],
    };
    const initialization = initializePositionDrawing(
      drawing,
      interval,
      symbolInfo.tickSize ?? symbolInfo.point,
      {
        ...requestedCreation,
        entryTime: timeline.entryTime,
        rightEdgeTime: timeline.rightEdgeTime,
      },
    );
    if (!initialization) return;
    drawing = initialization.drawing;
    const marketPrice = latestMarketPrice(candles);
    const prefill = buildOrderPrefillFromPositionDrawing(drawing, marketPrice, {
      symbolInfo,
    });
    if (prefill) {
      set(setOrderPrefillAtom, prefill);
      const language = _get(appLanguageAtom);
      const sideLabel = translate(
        language,
        positionSide === "long" ? "position.side.long" : "position.side.short",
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
        `Trade ticket filled from ${positionSide === "long" ? "Long" : "Short"} Position`,
      );
    }
  }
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
});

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
export const bringForwardAtom = atom(null, (_get, set, id: string) => {
  const drawing = _get(drawingsAtom).find((x) => x.id === id);
  if (!drawing) return;
  set(updateDrawingAtom, {
    id,
    patch: { zIndex: (drawing.zIndex ?? 0) + 1 },
  });
});

/** TV "Send backward" — one step down in the z-order. */
export const sendBackwardAtom = atom(null, (_get, set, id: string) => {
  const drawing = _get(drawingsAtom).find((x) => x.id === id);
  if (!drawing) return;
  set(updateDrawingAtom, {
    id,
    patch: { zIndex: (drawing.zIndex ?? 0) - 1 },
  });
});

export const selectDrawingAtom = atom(
  null,
  (_get, set, selectedDrawingId: string | null) => {
    set(selectedDrawingIdAtom, selectedDrawingId);
    set(
      selectedDrawingIdsAtom,
      selectedDrawingId ? new Set([selectedDrawingId]) : new Set(),
    );
    const drawing = selectedDrawingId
      ? _get(drawingsAtom).find((item) => item.id === selectedDrawingId)
      : null;
    if (isPositionDrawing(drawing)) {
      const prefill = buildOrderPrefillFromPositionDrawing(
        drawing,
        latestMarketPrice(_get(candlesAtom)),
        {
          symbolInfo: positionLotSymbolInfo(
            _get(symbolAtom),
            _get(mt5SymbolInfoAtom)[_get(symbolAtom)],
          ),
        },
      );
      if (prefill) set(setOrderPrefillAtom, prefill);
    }
  },
);

export const toggleSelectDrawingAtom = atom(null, (_get, set, id: string) => {
  const prev = _get(selectedDrawingIdsAtom);
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  set(selectedDrawingIdsAtom, next);
  const onlySelectedId = next.size === 1 ? [...next][0] : null;
  set(selectedDrawingIdAtom, onlySelectedId);
  const drawing = onlySelectedId
    ? _get(drawingsAtom).find((item) => item.id === onlySelectedId)
    : null;
  if (isPositionDrawing(drawing)) {
    const prefill = buildOrderPrefillFromPositionDrawing(
      drawing,
      latestMarketPrice(_get(candlesAtom)),
      {
        symbolInfo: positionLotSymbolInfo(
          _get(symbolAtom),
          _get(mt5SymbolInfoAtom)[_get(symbolAtom)],
        ),
      },
    );
    if (prefill) set(setOrderPrefillAtom, prefill);
  }
});

export const setSelectedDrawingIdsAtom = atom(
  null,
  (_get, set, ids: Iterable<string>) => {
    const selected = new Set(ids);
    set(selectedDrawingIdsAtom, selected);
    set(selectedDrawingIdAtom, selected.size === 1 ? [...selected][0] : null);
  },
);

export const selectAllAtom = atom(null, (_get, set) => {
  const ids = new Set(
    _get(drawingsAtom)
      .filter((d) => d.visible !== false)
      .map((d) => d.id),
  );
  set(selectedDrawingIdsAtom, ids);
  set(selectedDrawingIdAtom, null);
});

export const editingDrawingIdAtom = atom<string | null>(null);

export const setEditingDrawingAtom = atom(
  null,
  (_get, set, id: string | null) => {
    set(editingDrawingIdAtom, id);
  },
);

export const saveTemplateAtom = atom(
  null,
  (_get, set, arg: { id: string; name: string }) => {
    const d = _get(drawingsAtom).find((x) => x.id === arg.id);
    if (!d) return;
    const name = arg.name.trim();
    if (!name) return;
    const template: DrawingTemplate = {
      name,
      family: styleFamily(d.tool),
      color: d.color,
      ...pickDrawingTemplateStyle(d),
    };
    // Replace any existing template with the same name + family.
    const next = [
      ..._get(drawingTemplatesAtom).filter(
        (t) => !(t.name === name && t.family === template.family),
      ),
      template,
    ];
    set(drawingTemplatesAtom, next);
    localStore.set(TEMPLATES_KEY, next);
    if (_get(backendSessionAtom)) {
      void saveDrawingTemplate(localTemplateToBackend(template))
        .then((row) => {
          const saved = backendTemplateToLocal(row);
          const latest = _get(drawingTemplatesAtom);
          const updated = [
            ...latest.filter(
              (t) => !(t.name === saved.name && t.family === saved.family),
            ),
            saved,
          ];
          set(drawingTemplatesAtom, updated);
          localStore.set(TEMPLATES_KEY, updated);
        })
        .catch((error) => {
          set(logAtom, "error", `Template save failed: ${apiMessage(error)}`);
        });
    }
  },
);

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

export const deleteTemplateAtom = atom(
  null,
  (_get, set, arg: { name: string; family: DrawingTemplate["family"] }) => {
    const removed = _get(drawingTemplatesAtom).find(
      (t) => t.name === arg.name && t.family === arg.family,
    );
    const next = _get(drawingTemplatesAtom).filter(
      (t) => !(t.name === arg.name && t.family === arg.family),
    );
    set(drawingTemplatesAtom, next);
    localStore.set(TEMPLATES_KEY, next);
    if (_get(backendSessionAtom) && removed?.id) {
      void deleteDrawingTemplate(removed.id).catch((error) => {
        set(logAtom, "error", `Template delete failed: ${apiMessage(error)}`);
      });
    }
  },
);
