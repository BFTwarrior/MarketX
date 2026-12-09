"use client";

import { useEffect, useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type { Candle, Drawing, DrawingTool, Timeframe } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import { TF_SECONDS } from "@/types";
import { useI18n } from "@/hooks/useI18n";
import {
  activeToolAtom,
  addDrawingAtom,
  batchUpdateDrawingsAtom,
  candlesAtom,
  drawColorAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  drawingToolPreferencesAtom,
  drawingsAtom,
  duplicateDrawingAtom,
  removeDrawingAtom,
  selectAllAtom,
  selectDrawingAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  setActiveToolAtom,
  setEditingDrawingAtom,
  setSymbolAtom,
  setTimeframeAtom,
  symbolAtom,
  timeframeAtom,
  toggleSelectDrawingAtom,
  updateDrawingAtom,
  resolvedChartTimeZoneAtom,
} from "@/store/chartStore";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { chartColors } from "../chartTheme";
import { useChartCtx } from "../ChartContext";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { isDrawingVisibleAtTimeframe } from "./visibility/drawingIntervalVisibility";
import { resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import { useCommandHistory } from "./history/useCommandHistory";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
import type { DrawingAdapterInteractionContext } from "./tools/ToolRegistry";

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
  const ctx = useChartCtx();
  const { t, language } = useI18n();
  const drawings = useAtomValue(drawingsAtom);
  const activeTool = useAtomValue(activeToolAtom);
  const drawColor = useAtomValue(drawColorAtom);
  const theme = useAtomValue(themeAtom);
  const anchorBackgroundRef = useRef(chartColors(theme).background);
  anchorBackgroundRef.current = chartColors(theme).background;
  const drawingToolPreferences = useAtomValue(drawingToolPreferencesAtom);
  const storeCandles = useAtomValue(candlesAtom);
  const candles = ctx?.candles ?? storeCandles;
  const selectedDrawingId = useAtomValue(selectedDrawingIdAtom);
  const selectedDrawingIds = useAtomValue(selectedDrawingIdsAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const chartStyle = useAtomValue(chartSettingsAtom).symbol.style;
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const drawingChartId = useAtomValue(drawingChartIdAtom);
  const barIntervalSeconds = useMemo(
    () => resolveCandleBarIntervalSeconds(candles, TF_SECONDS[timeframe], 60),
    [candles, timeframe],
  );
  const mt5SymbolInfo = useAtomValue(mt5SymbolInfoAtom)[symbol];
  const catalog = useMarketSymbol(symbol);
  const marketContext = useMemo<DrawingMarketContext>(() => {
    const tickSize = mt5SymbolInfo?.tickSize ?? mt5SymbolInfo?.point ?? catalog?.tickSize;
    const tickValue = mt5SymbolInfo?.tickValue;
    const pointValue =
      Number.isFinite(tickValue) && Number(tickValue) > 0 &&
      Number.isFinite(tickSize) && Number(tickSize) > 0
        ? Number(tickValue) / Number(tickSize)
        : 1;
    return {
      symbol,
      candles,
      timeZone,
      tickSize,
      pricePrecision: catalog?.pricePrecision ?? 2,
      pointValue,
    };
  }, [candles, catalog, mt5SymbolInfo, symbol, timeZone]);
  const visibleDrawings = useMemo(
    () => drawings.filter((drawing) => isDrawingVisibleAtTimeframe(drawing, timeframe, chartStyle)),
    [chartStyle, drawings, timeframe],
  );
  const interactionVisibleDrawingsCacheRef = useRef({ drawings, timeframe, visibleDrawings });
  interactionVisibleDrawingsCacheRef.current = { drawings, timeframe, visibleDrawings };

  const addDrawing = useSetAtom(addDrawingAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const batchUpdateDrawings = useSetAtom(batchUpdateDrawingsAtom);
  const selectDrawing = useSetAtom(selectDrawingAtom);
  const toggleSelectDrawing = useSetAtom(toggleSelectDrawingAtom);
  const removeDrawing = useSetAtom(removeDrawingAtom);
  const duplicateDrawing = useSetAtom(duplicateDrawingAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const selectAll = useSetAtom(selectAllAtom);
  const commandHistory = useCommandHistory(addDrawing, removeDrawing, updateDrawing, batchUpdateDrawings);

  const adapterContext = {
    tickSize: marketContext.tickSize,
    barIntervalSeconds,
    barSpacing: ctx?.chart.timeScale().options().barSpacing,
    candles: marketContext.candles,
  };
  const stateRef = useRef<DrawingLayerRuntimeState>({
    drawings: [],
    visibleDrawings: [],
    activeTool: "crosshair",
    drawColor: "#2962ff",
    drawingToolPreferences,
    candles,
    symbol,
    timeframe,
    barIntervalSeconds,
    marketContext,
    language,
    adapterContext,
    drawingsLocked: false,
    ctxReady: false,
    drawingsHidden: false,
    selectedDrawingId: null,
    selectedDrawingIds: new Set<string>(),
  });
  stateRef.current = {
    ctxReady: !!ctx,
    drawings,
    visibleDrawings,
    activeTool,
    drawColor,
    drawingToolPreferences,
    candles,
    symbol,
    timeframe,
    barIntervalSeconds,
    marketContext,
    language,
    adapterContext,
    drawingsLocked: false,
    drawingsHidden: false,
    selectedDrawingId,
    selectedDrawingIds,
  };

  useEffect(() => {
    if (selectedDrawingId && !visibleDrawings.some((drawing) => drawing.id === selectedDrawingId)) {
      selectDrawing(null);
    }
  }, [selectDrawing, selectedDrawingId, visibleDrawings]);

  return {
    ctx,
    t,
    language,
    drawings,
    visibleDrawings,
    activeTool,
    drawColor,
    drawingToolPreferences,
    candles,
    selectedDrawingId,
    selectedDrawingIds,
    symbol,
    timeframe,
    timeZone,
    drawingLayoutId,
    drawingChartId,
    barIntervalSeconds,
    marketContext,
    anchorBackgroundRef,
    interactionVisibleDrawingsCacheRef,
    stateRef,
    setActiveTool,
    setSymbol,
    setTimeframe,
    setEditingDrawing,
    addDrawing,
    updateDrawing,
    removeDrawing,
    selectDrawing,
    toggleSelectDrawing,
    duplicateDrawing,
    selectAll,
    ...commandHistory,
  };
}

export type DrawingLayerModel = ReturnType<typeof useDrawingLayerState>;
