"use client";
import { useCallback } from "react";
import { getDefaultStore } from "jotai";
import {
 activeToolAtom, candlesAtom, drawColorAtom, drawingsAtom, drawingToolPreferencesAtom,
 selectedDrawingIdAtom, selectedDrawingIdsAtom, symbolAtom, timeframeAtom,
} from "@/store/chartStore";
import { TF_SECONDS } from "@/types";
import { getMarketDataState, getRecentMarketTickCoverage, getRecentMarketTicks } from "@/store/marketDataStore";
import { isDrawingVisibleAtTimeframe } from "./visibility/drawingIntervalVisibility";
import { resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import type { ChartCtx } from "../ChartContext";
import type { DrawingLayerRuntimeState } from "./useDrawingLayerState";
import type { DrawingCoordinates } from "./useDrawingCoordinates";
import type { InteractionStateReadOptions } from "./interaction/DrawingInteractionManager";

export function useDrawingInteractionStateReader(options: {
 stateRef: React.RefObject<DrawingLayerRuntimeState>;
 ctxRef: React.RefObject<ChartCtx | null>;
 visibleDrawingsCacheRef: React.RefObject<{
  drawings: import("@/types").Drawing[];
  timeframe: import("@/types").Timeframe;
  visibleDrawings: import("@/types").Drawing[];
 }>;
}): (options?: InteractionStateReadOptions) => DrawingLayerRuntimeState & {
 cachedCandles?: ReturnType<typeof getMarketDataState>["candles"];
 recentTicks?: ReturnType<typeof getRecentMarketTicks>;
 recentTickCoverage?: ReturnType<typeof getRecentMarketTickCoverage>;
 paneHeight?: number;
} {
 const {stateRef, ctxRef, visibleDrawingsCacheRef} = options;
 return useCallback((readOptions?: InteractionStateReadOptions) => {
  const store = getDefaultStore();
  const currentTimeframe = store.get(timeframeAtom);
  const currentSymbol = store.get(symbolAtom);
  const currentDrawings = store.get(drawingsAtom);
  const cache = visibleDrawingsCacheRef.current;
  const currentVisible = cache.drawings === currentDrawings && cache.timeframe === currentTimeframe
   ? cache.visibleDrawings
   : currentDrawings.filter((drawing) => isDrawingVisibleAtTimeframe(drawing, currentTimeframe));
  if (cache.drawings !== currentDrawings || cache.timeframe !== currentTimeframe) {
   (visibleDrawingsCacheRef as React.MutableRefObject<typeof cache>).current = {
    drawings: currentDrawings, timeframe: currentTimeframe, visibleDrawings: currentVisible,
   };
  }
  const snapshotData = readOptions?.includeSnapshotData ? getMarketDataState() : undefined;
  const candles = ctxRef.current?.candles ?? store.get(candlesAtom);
  return {
   ...stateRef.current,
   activeTool: store.get(activeToolAtom),
   drawColor: store.get(drawColorAtom),
   drawingToolPreferences: store.get(drawingToolPreferencesAtom),
   drawings: currentVisible,
   visibleDrawings: currentVisible,
   selectedDrawingId: store.get(selectedDrawingIdAtom),
   selectedDrawingIds: store.get(selectedDrawingIdsAtom),
   candles,
   symbol: currentSymbol,
   timeframe: currentTimeframe,
   cachedCandles: snapshotData?.candles,
   recentTicks: readOptions?.includeSnapshotData ? getRecentMarketTicks(currentSymbol) : undefined,
   recentTickCoverage: readOptions?.includeSnapshotData ? getRecentMarketTickCoverage(currentSymbol) : undefined,
   adapterContext: {
    tickSize: stateRef.current.marketContext.tickSize,
    barIntervalSeconds: resolveCandleBarIntervalSeconds(candles, TF_SECONDS[currentTimeframe], 60),
    barSpacing: ctxRef.current?.chart.timeScale().options().barSpacing,
    candles,
   },
   paneHeight: (() => {
    const height = ctxRef.current?.chart.panes()[0]?.getHTMLElement()?.getBoundingClientRect().height;
    return Number.isFinite(height) && (height ?? 0) > 0 ? height : undefined;
   })(),
  };
 }, [ctxRef, stateRef, visibleDrawingsCacheRef]);
}
