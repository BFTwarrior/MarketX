"use client";

import { useEffect, useRef } from "react";
import type { Candle, Drawing, DrawingTool, Timeframe } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
import type { DrawingAdapterInteractionContext } from "./tools/ToolRegistry";
import { useDrawingLayerInputs } from "./useDrawingLayerInputs";

export type DrawingMarketContext = {
  symbol: string;
  candles: Candle[];
  timeZone: string;
  tickSize?: number;
  pricePrecision: number;
  pointValue: number;
};

export type DrawingLayerRuntimeState = {
  drawings: Drawing[];
  visibleDrawings: Drawing[];
  activeTool: DrawingTool;
  drawColor: string;
  drawingToolPreferences: DrawingToolPreferences;
  candles: Candle[];
  symbol: string;
  timeframe: Timeframe;
  barIntervalSeconds: number;
  marketContext: DrawingMarketContext;
  language: AppLanguage;
  adapterContext: DrawingAdapterInteractionContext & { candles: Candle[] };
  drawingsLocked: boolean;
  ctxReady: boolean;
  drawingsHidden: boolean;
  selectedDrawingId: string | null;
  selectedDrawingIds: Set<string>;
};

export function useDrawingLayerState() {
  const layer = useDrawingLayerInputs();
  const adapterContext = {
    tickSize: layer.marketContext.tickSize,
    barIntervalSeconds: layer.barIntervalSeconds,
    barSpacing: layer.ctx?.chart.timeScale().options().barSpacing,
    candles: layer.marketContext.candles,
  };
  const stateRef = useRef<DrawingLayerRuntimeState>({
    drawings: [],
    visibleDrawings: [],
    activeTool: "crosshair",
    drawColor: "#2962ff",
    drawingToolPreferences: layer.drawingToolPreferences,
    candles: layer.candles,
    symbol: layer.symbol,
    timeframe: layer.timeframe,
    barIntervalSeconds: layer.barIntervalSeconds,
    marketContext: layer.marketContext,
    language: layer.language,
    adapterContext,
    drawingsLocked: false,
    ctxReady: false,
    drawingsHidden: false,
    selectedDrawingId: null,
    selectedDrawingIds: new Set<string>(),
  });
  stateRef.current = {
    ctxReady: !!layer.ctx,
    drawings: layer.drawings,
    visibleDrawings: layer.visibleDrawings,
    activeTool: layer.activeTool,
    drawColor: layer.drawColor,
    drawingToolPreferences: layer.drawingToolPreferences,
    candles: layer.candles,
    symbol: layer.symbol,
    timeframe: layer.timeframe,
    barIntervalSeconds: layer.barIntervalSeconds,
    marketContext: layer.marketContext,
    language: layer.language,
    adapterContext,
    drawingsLocked: false,
    drawingsHidden: false,
    selectedDrawingId: layer.selectedDrawingId,
    selectedDrawingIds: layer.selectedDrawingIds,
  };

  useEffect(() => {
    if (
      layer.selectedDrawingId &&
      !layer.visibleDrawings.some((drawing) => drawing.id === layer.selectedDrawingId)
    ) {
      layer.selectDrawing(null);
    }
  }, [layer.selectDrawing, layer.selectedDrawingId, layer.visibleDrawings]);

  return { ...layer, stateRef };
}

export type DrawingLayerModel = ReturnType<typeof useDrawingLayerState>;
