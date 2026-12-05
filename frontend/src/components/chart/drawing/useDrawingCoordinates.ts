"use client";
import { useCallback, useRef } from "react";
import { getDefaultStore } from "jotai";
import type { UTCTimestamp } from "lightweight-charts";
import type { Candle, Drawing, Point } from "@/types";
import type { ChartCtx } from "../ChartContext";
import { setChartInteractionLocked } from "../chartInteractionLock";
import { candlesAtom, timeframeAtom } from "@/store/chartStore";
import { TF_SECONDS } from "@/types";
import { effectiveMagnetMode, snapPointWithMagnetSources } from "./interaction/OhlcMagnetSnap";
import { getFrameClientRect } from "./interaction/FrameRectCache";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { resolveCandleBarIntervalSeconds, drawingTimeToCoordinate } from "./coordinates/drawingCoordinates";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
export type DrawingCoordinates = {
 ctxRef: React.MutableRefObject<ChartCtx | null>;
 toX: (time: number) => number | null; toY: (price: number) => number | null;
 fromEvent: (event: PointerEvent) => Point | null;
 snapPoint: (point: Point, tool: Drawing["tool"], event: PointerEvent) => Point;
 freezeChart: (busy: boolean) => void;
};
export function useDrawingCoordinates(options: {
 ctx: ChartCtx | null; canvasRef: React.RefObject<HTMLCanvasElement | null>;
 candles: Candle[]; drawingToolPreferences: DrawingToolPreferences;
}): DrawingCoordinates {
 const {ctx, canvasRef, candles, drawingToolPreferences} = options;
 const ctxRef = useRef(ctx);
 ctxRef.current = ctx;
 const toX = useCallback((time: number) => {
  const chart = ctxRef.current?.chart;
  if (!chart) return null;
  const current = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
  return drawingTimeToCoordinate(chart, current, TF_SECONDS[getDefaultStore().get(timeframeAtom)], time);
 }, []);
 const toY = useCallback((price: number) => ctxRef.current?.candleSeries.priceToCoordinate(price) ?? null, []);
 const freezeChart = useCallback((busy: boolean) => {
  const chart = ctxRef.current?.chart;
  if (chart) setChartInteractionLocked(chart, "drawing-imperative", busy);
 }, []);
 const fromEvent = useCallback((event: PointerEvent): Point | null => {
  const chartContext = ctxRef.current;
  const canvas = canvasRef.current;
  if (!chartContext || !canvas) return null;
  const rect = getFrameClientRect(canvas);
  const localX = event.clientX - rect.left;
  const localY = event.clientY - rect.top;
  const timeScale = chartContext.chart.timeScale();
  let time = timeScale.coordinateToTime(localX) as number | null;
  const current = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
  const firstTime = current[0]?.time;
  const lastTime = current[current.length - 1]?.time;
  if (time == null || (firstTime != null && lastTime != null && (time < firstTime || time > lastTime))) {
   const logical = timeScale.coordinateToLogical(localX);
   if (logical != null && current.length >= 2) {
    const lastIndex = current.length - 1;
    const configured = resolveCandleBarIntervalSeconds(current, TF_SECONDS[getDefaultStore().get(timeframeAtom)], 60);
    const observed = current[lastIndex].time - current[lastIndex - 1].time;
    const interval = Number.isFinite(configured) && configured > 0 ? configured : observed;
    for (let index = lastIndex; index >= 0; index--) {
     const anchorX = timeScale.timeToCoordinate(current[index].time as UTCTimestamp);
     if (anchorX == null) continue;
     const anchorLogical = timeScale.coordinateToLogical(anchorX);
     if (anchorLogical == null) continue;
     time = current[index].time + Math.round(logical - anchorLogical) * interval;
     break;
    }
   }
  }
  const price = chartContext.candleSeries.coordinateToPrice(localY);
  if (time == null || price == null) return null;
  return {time, price};
 }, [canvasRef]);
 const snapPoint = useCallback((point: Point, tool: Drawing["tool"], event: PointerEvent): Point => {
  if (!getDrawingToolManifestEntry(tool).magnetEligible) return point;
  const mode = effectiveMagnetMode(drawingToolPreferences.magnetEnabled, drawingToolPreferences.magnetMode, event.ctrlKey || event.metaKey);
  if (!mode) return point;
  return snapPointWithMagnetSources({
   point, candles, indicators: ctx?.indicatorPoints ?? [], mode,
   snapToIndicators: drawingToolPreferences.snapToIndicators, toX, toY,
  }).point;
 }, [candles, ctx?.indicatorPoints, drawingToolPreferences.magnetEnabled, drawingToolPreferences.magnetMode, drawingToolPreferences.snapToIndicators, toX, toY]);
 return {ctxRef, toX, toY, fromEvent, snapPoint, freezeChart};
}
