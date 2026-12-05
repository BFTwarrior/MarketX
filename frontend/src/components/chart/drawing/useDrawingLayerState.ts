"use client";
import { useEffect, useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type { ExtractAtomArgs, ExtractAtomResult } from "jotai/vanilla";
import type { Candle, Drawing, Timeframe } from "@/types";
import {
 candlesAtom, drawingsAtom, activeToolAtom, drawColorAtom, drawingChartIdAtom,
 drawingLayoutIdAtom, drawingToolPreferencesAtom, selectedDrawingIdAtom,
 selectedDrawingIdsAtom, addDrawingAtom, updateDrawingAtom, batchUpdateDrawingsAtom,
 selectDrawingAtom, toggleSelectDrawingAtom, removeDrawingAtom, duplicateDrawingAtom,
 setActiveToolAtom, setEditingDrawingAtom, selectAllAtom, symbolAtom, setSymbolAtom,
 timeframeAtom, setTimeframeAtom, resolvedChartTimeZoneAtom,
} from "@/store/chartStore";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { chartColors } from "../chartTheme";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { useChartCtx, type ChartCtx } from "../ChartContext";
import { useI18n } from "@/hooks/useI18n";
import { TF_SECONDS } from "@/types";
import { resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import { isDrawingVisibleAtTimeframe } from "./visibility/drawingIntervalVisibility";
import { useCommandHistory } from "./history/useCommandHistory";
import type { DrawingMarketContext } from "./drawingRenderer";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";

type Setter<A> = (...args: ExtractAtomArgs<A>) => ExtractAtomResult<A>;
export type DrawingLayerRuntimeState = {
 drawings: Drawing[]; visibleDrawings: Drawing[]; activeTool: Drawing["tool"];
 drawColor: string; drawingToolPreferences: DrawingToolPreferences; candles: Candle[];
 symbol: string; timeframe: Timeframe; barIntervalSeconds: number;
 marketContext: DrawingMarketContext; language: ReturnType<typeof useI18n>["language"];
 adapterContext: { tickSize?: number; barIntervalSeconds: number; barSpacing?: number; candles: readonly { time: number }[] };
 drawingsLocked: boolean; ctxReady: boolean; drawingsHidden: boolean;
 selectedDrawingId: string | null; selectedDrawingIds: Set<string>;
};
export type DrawingLayerModel = {
 ctx: ChartCtx | null; t: ReturnType<typeof useI18n>["t"];
 language: ReturnType<typeof useI18n>["language"];
 drawings: Drawing[]; visibleDrawings: Drawing[]; selectedDrawingId: string | null; selectedDrawingIds: Set<string>; activeTool: Drawing["tool"];
 drawColor: string; drawingToolPreferences: DrawingToolPreferences; candles: Candle[];
 symbol: string; timeframe: Timeframe; drawingLayoutId: string; drawingChartId: string;
 marketContext: DrawingMarketContext;
 stateRef: React.MutableRefObject<DrawingLayerRuntimeState>;
 interactionVisibleDrawingsCacheRef: React.MutableRefObject<{drawings: Drawing[]; timeframe: Timeframe; visibleDrawings: Drawing[]}>;
 anchorBackgroundRef: React.MutableRefObject<string>;
 addDrawing: Setter<typeof addDrawingAtom>; updateDrawing: Setter<typeof updateDrawingAtom>;
 selectDrawing: Setter<typeof selectDrawingAtom>; toggleSelectDrawing: Setter<typeof toggleSelectDrawingAtom>;
 removeDrawing: Setter<typeof removeDrawingAtom>; duplicateDrawing: Setter<typeof duplicateDrawingAtom>;
 setActiveTool: Setter<typeof setActiveToolAtom>; setSymbol: Setter<typeof setSymbolAtom>;
 setTimeframe: Setter<typeof setTimeframeAtom>; setEditingDrawing: Setter<typeof setEditingDrawingAtom>;
 selectAll: Setter<typeof selectAllAtom>;
 manager: ReturnType<typeof useCommandHistory>["manager"];
 commitMoves: ReturnType<typeof useCommandHistory>["commitMoves"];
 undo: ReturnType<typeof useCommandHistory>["undo"]; redo: ReturnType<typeof useCommandHistory>["redo"];
 execute: ReturnType<typeof useCommandHistory>["execute"];
};
export function useDrawingLayerState(): DrawingLayerModel {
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
  const pointValue = Number.isFinite(tickValue) && Number(tickValue) > 0 &&
   Number.isFinite(tickSize) && Number(tickSize) > 0 ? Number(tickValue) / Number(tickSize) : 1;
  return { symbol, candles, timeZone, tickSize, pricePrecision: catalog?.pricePrecision ?? 2, pointValue };
 }, [candles, catalog, mt5SymbolInfo, symbol, timeZone]);
 const visibleDrawings = useMemo(
  () => drawings.filter((d) => isDrawingVisibleAtTimeframe(d, timeframe, chartStyle)),
  [chartStyle, drawings, timeframe],
 );
 const interactionVisibleDrawingsCacheRef = useRef({drawings, timeframe, visibleDrawings});
 interactionVisibleDrawingsCacheRef.current = {drawings, timeframe, visibleDrawings};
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
 const history = useCommandHistory(addDrawing, removeDrawing, updateDrawing, batchUpdateDrawings);
 const stateRef = useRef<DrawingLayerRuntimeState>({
  drawings, visibleDrawings, activeTool, drawColor, drawingToolPreferences, candles,
  symbol, timeframe, barIntervalSeconds, marketContext, language,
  adapterContext: {tickSize: marketContext.tickSize, barIntervalSeconds,
   barSpacing: ctx?.chart.timeScale().options().barSpacing, candles: marketContext.candles},
  drawingsLocked: false, ctxReady: !!ctx, drawingsHidden: false, selectedDrawingId, selectedDrawingIds,
 });
 stateRef.current = {
  drawings, visibleDrawings, activeTool, drawColor, drawingToolPreferences, candles,
  symbol, timeframe, barIntervalSeconds, marketContext, language,
  adapterContext: {tickSize: marketContext.tickSize, barIntervalSeconds,
   barSpacing: ctx?.chart.timeScale().options().barSpacing, candles: marketContext.candles},
  drawingsLocked: false, ctxReady: !!ctx, drawingsHidden: false, selectedDrawingId, selectedDrawingIds,
 };
 useEffect(() => {
  if (selectedDrawingId && !visibleDrawings.some((d) => d.id === selectedDrawingId)) selectDrawing(null);
 }, [selectDrawing, selectedDrawingId, visibleDrawings]);
 return {
  ctx, t, language, drawings, visibleDrawings, selectedDrawingId, selectedDrawingIds, activeTool, drawColor, drawingToolPreferences,
  candles, symbol, timeframe, drawingLayoutId, drawingChartId, marketContext, stateRef,
  interactionVisibleDrawingsCacheRef, anchorBackgroundRef, addDrawing, updateDrawing,
  selectDrawing, toggleSelectDrawing, removeDrawing, duplicateDrawing, setActiveTool, setSymbol,
  setTimeframe, setEditingDrawing, selectAll, manager: history.manager,
  commitMoves: history.commitMoves, undo: history.undo, redo: history.redo, execute: history.execute,
 };
}
