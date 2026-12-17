"use client";

import { useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { TF_SECONDS } from "@/types";
import { useI18n } from "@/hooks/useI18n";
import * as chart from "@/store/chartStore";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { chartColors } from "../chartTheme";
import { useChartCtx } from "../ChartContext";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { isDrawingVisibleAtTimeframe } from "./visibility/drawingIntervalVisibility";
import { resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import { useCommandHistory } from "./history/useCommandHistory";
import type { DrawingMarketContext } from "./useDrawingLayerState";

function useLayerCommands() {
  const addDrawing = useSetAtom(chart.addDrawingAtom);
  const removeDrawing = useSetAtom(chart.removeDrawingAtom);
  const updateDrawing = useSetAtom(chart.updateDrawingAtom);
  const updateMany = useSetAtom(chart.batchUpdateDrawingsAtom);
  const history = useCommandHistory(addDrawing, removeDrawing, updateDrawing, updateMany);
  return {
    addDrawing,
    removeDrawing,
    updateDrawing,
    duplicateDrawing: useSetAtom(chart.duplicateDrawingAtom),
    selectAll: useSetAtom(chart.selectAllAtom),
    selectDrawing: useSetAtom(chart.selectDrawingAtom),
    toggleSelectDrawing: useSetAtom(chart.toggleSelectDrawingAtom),
    setEditingDrawing: useSetAtom(chart.setEditingDrawingAtom),
    setActiveTool: useSetAtom(chart.setActiveToolAtom),
    setSymbol: useSetAtom(chart.setSymbolAtom),
    setTimeframe: useSetAtom(chart.setTimeframeAtom),
    ...history,
  };
}

function useLayerVisibility(timeframe: import("@/types").Timeframe) {
  const drawings = useAtomValue(chart.drawingsAtom);
  const style = useAtomValue(chartSettingsAtom).symbol.style;
  const visibleDrawings = useMemo(
    () => drawings.filter((item) => isDrawingVisibleAtTimeframe(item, timeframe, style)),
    [drawings, timeframe, style],
  );
  const view = { drawings, timeframe, visibleDrawings };
  const cache = useRef(view);
  cache.current = view;
  return { ...view, interactionVisibleDrawingsCacheRef: cache };
}

function useLayerMarket() {
  const ctx = useChartCtx();
  const fallback = useAtomValue(chart.candlesAtom);
  const candles = ctx?.candles ?? fallback;
  const symbol = useAtomValue(chart.symbolAtom);
  const timeframe = useAtomValue(chart.timeframeAtom);
  const timeZone = useAtomValue(chart.resolvedChartTimeZoneAtom);
  const barIntervalSeconds = useMemo(
    () => resolveCandleBarIntervalSeconds(candles, TF_SECONDS[timeframe], 60),
    [candles, timeframe],
  );
  const instrument = useAtomValue(mt5SymbolInfoAtom)[symbol];
  const catalog = useMarketSymbol(symbol);
  const marketContext = useMemo<DrawingMarketContext>(() => {
    const tickSize = instrument?.tickSize ?? instrument?.point ?? catalog?.tickSize;
    const value = instrument?.tickValue;
    const canScale =
      Number.isFinite(value) && Number(value) > 0 && Number.isFinite(tickSize) && Number(tickSize) > 0;
    return {
      candles,
      symbol,
      timeZone,
      tickSize,
      pointValue: canScale ? Number(value) / Number(tickSize) : 1,
      pricePrecision: catalog?.pricePrecision ?? 2,
    };
  }, [instrument, catalog, symbol, candles, timeZone]);
  return { ctx, candles, symbol, timeframe, timeZone, marketContext, barIntervalSeconds };
}

export function useDrawingLayerInputs() {
  const { language, t } = useI18n();
  const market = useLayerMarket();
  const visibility = useLayerVisibility(market.timeframe);
  const background = chartColors(useAtomValue(themeAtom)).background;
  const anchorBackgroundRef = useRef(background);
  anchorBackgroundRef.current = background;
  return {
    language,
    t,
    anchorBackgroundRef,
    ...market,
    ...visibility,
    activeTool: useAtomValue(chart.activeToolAtom),
    drawingToolPreferences: useAtomValue(chart.drawingToolPreferencesAtom),
    drawColor: useAtomValue(chart.drawColorAtom),
    selectedDrawingId: useAtomValue(chart.selectedDrawingIdAtom),
    selectedDrawingIds: useAtomValue(chart.selectedDrawingIdsAtom),
    drawingLayoutId: useAtomValue(chart.drawingLayoutIdAtom),
    drawingChartId: useAtomValue(chart.drawingChartIdAtom),
    ...useLayerCommands(),
  };
}
