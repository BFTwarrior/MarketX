"use client";

import { useCallback, useRef } from "react";
import type { RefObject } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import { getDefaultStore } from "jotai";
import type { Candle, Drawing, Point } from "@/types";
import { timeframeAtom, candlesAtom } from "@/store/chartStore";
import { TF_SECONDS } from "@/types";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
import type { ChartCtx } from "../ChartContext";
import { drawingTimeToCoordinate, resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import { effectiveMagnetMode, snapPointWithMagnetSources } from "./interaction/OhlcMagnetSnap";
import { getFrameClientRect } from "./interaction/FrameRectCache";
import { setChartInteractionLocked } from "../chartInteractionLock";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";

export type DrawingCanvasRef = RefObject<HTMLCanvasElement | null>;

export type DrawingCoordinateOptions = {
  ctx: ChartCtx | null;
  canvasRef: DrawingCanvasRef;
  candles: Candle[];
  drawingToolPreferences: DrawingToolPreferences;
};

export function useDrawingCoordinates({
  ctx,
  canvasRef,
  candles,
  drawingToolPreferences,
}: DrawingCoordinateOptions) {
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const toX = useCallback((time: number) => {
    const chart = ctxRef.current?.chart;
    if (!chart) return null;
    const currentCandles = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
    return drawingTimeToCoordinate(
      chart,
      currentCandles,
      TF_SECONDS[getDefaultStore().get(timeframeAtom)],
      time,
    );
  }, []);

  const toY = useCallback(
    (price: number) => ctxRef.current?.candleSeries.priceToCoordinate(price) ?? null,
    [],
  );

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
    const currentCandles = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
    const firstTime = currentCandles[0]?.time;
    const lastTime = currentCandles[currentCandles.length - 1]?.time;
    if (
      time == null ||
      (firstTime != null && lastTime != null && (time < firstTime || time > lastTime))
    ) {
      const logical = timeScale.coordinateToLogical(localX);
      if (logical != null && currentCandles.length >= 2) {
        const lastIndex = currentCandles.length - 1;
        const configuredInterval = resolveCandleBarIntervalSeconds(
          currentCandles,
          TF_SECONDS[getDefaultStore().get(timeframeAtom)],
          60,
        );
        const observedInterval = currentCandles[lastIndex].time - currentCandles[lastIndex - 1].time;
        const interval = Number.isFinite(configuredInterval) && configuredInterval > 0
          ? configuredInterval
          : observedInterval;
        for (let index = lastIndex; index >= 0; index--) {
          const anchorX = timeScale.timeToCoordinate(currentCandles[index].time as UTCTimestamp);
          if (anchorX == null) continue;
          const anchorLogical = timeScale.coordinateToLogical(anchorX);
          if (anchorLogical == null) continue;
          const barDelta = Math.round(logical - anchorLogical);
          time = currentCandles[index].time + barDelta * interval;
          break;
        }
      }
    }
    const price = chartContext.candleSeries.coordinateToPrice(localY);
    if (time == null || price == null) return null;
    return { time: time as number, price };
  }, [canvasRef]);

  const snapPoint = useCallback(
    (point: Point, tool: Drawing["tool"], event: PointerEvent): Point => {
      if (!getDrawingToolManifestEntry(tool).magnetEligible) return point;
      const mode = effectiveMagnetMode(
        drawingToolPreferences.magnetEnabled,
        drawingToolPreferences.magnetMode,
        event.ctrlKey || event.metaKey,
      );
      if (!mode) return point;
      return snapPointWithMagnetSources({
        point,
        candles,
        indicators: ctx?.indicatorPoints ?? [],
        mode,
        snapToIndicators: drawingToolPreferences.snapToIndicators,
        toX,
        toY,
      }).point;
    },
    [candles, ctx?.indicatorPoints, drawingToolPreferences.magnetEnabled, drawingToolPreferences.magnetMode, drawingToolPreferences.snapToIndicators, toX, toY],
  );

  return { ctxRef, toX, toY, fromEvent, snapPoint, freezeChart };
}

export type DrawingCoordinates = ReturnType<typeof useDrawingCoordinates>;
