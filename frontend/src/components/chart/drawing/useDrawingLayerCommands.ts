"use client";
import { useCallback } from "react";
import type { RefObject } from "react";
import { getDefaultStore } from "jotai";
import type { Drawing } from "@/types";
import { timeframeAtom } from "@/store/chartStore";
import { TF_SECONDS } from "@/types";
import type { DrawingLayerModel } from "./useDrawingLayerState";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { ChartCtx } from "../ChartContext";
import { CreateDrawingCommand } from "./history/CommandManager";
import { resolveCandleBarIntervalSeconds } from "./coordinates/drawingCoordinates";
import {
 POSITION_DEFAULT_RISK_HEIGHT_PX, POSITION_DEFAULT_MIN_WIDTH_PX,
 positionBarCountForViewport, positionRiskDistanceForViewport,
 resolvePositionCreationTimeline, type PositionDrawingCreationOptions,
} from "./tools/positionCreation";

export function useDrawingLayerCommands(options: {
 canvasRef: RefObject<HTMLCanvasElement | null>;
 ctxRef: RefObject<ChartCtx | null>;
 addDrawing: DrawingLayerModel["addDrawing"];
 removeDrawing: (id: string) => void;
 execute: (command: CreateDrawingCommand) => void;
 toX: (time: number) => number | null;
}): (drawing: Drawing) => void {
 const {canvasRef, ctxRef, addDrawing, removeDrawing, execute, toX} = options;
 return useCallback((drawing: Drawing) => {
  let positionCreation: PositionDrawingCreationOptions | undefined;
  if (getDrawingToolManifestEntry(drawing.tool).positionSide &&
      drawing.points.length === 1 && drawing.points[0]) {
   const chartContext = ctxRef.current;
   const canvasRect = canvasRef.current?.getBoundingClientRect();
   const entry = drawing.points[0].price;
   const entryY = chartContext?.candleSeries.priceToCoordinate(entry);
   const barSpacing = chartContext?.chart.timeScale().options().barSpacing;
   const entryX = toX(drawing.points[0].time);
   const availableRightWidth = canvasRect && entryX != null
    ? Math.max(1, canvasRect.width - entryX - 12) : undefined;
   const barCount = positionBarCountForViewport(barSpacing, POSITION_DEFAULT_MIN_WIDTH_PX, availableRightWidth);
   const candles = chartContext?.candles ?? [];
   const creationBarIntervalSeconds = resolveCandleBarIntervalSeconds(
    candles, TF_SECONDS[getDefaultStore().get(timeframeAtom)], 60,
   );
   const timeline = resolvePositionCreationTimeline(drawing.points[0].time, creationBarIntervalSeconds, barCount, candles);
   let riskPriceDistance: number | undefined;
   if (chartContext && canvasRect && entryY != null && Number.isFinite(entryY)) {
    const symmetricRoom = Math.max(0, Math.min(entryY, canvasRect.height - entryY));
    if (symmetricRoom > 0) {
     const riskHeightPx = Math.max(1, Math.min(POSITION_DEFAULT_RISK_HEIGHT_PX, symmetricRoom * 0.55));
     riskPriceDistance = positionRiskDistanceForViewport(
      entry,
      chartContext.candleSeries.coordinateToPrice(entryY - riskHeightPx),
      chartContext.candleSeries.coordinateToPrice(entryY + riskHeightPx),
     );
    }
   }
   positionCreation = {barCount, riskPriceDistance, entryTime: timeline.entryTime, rightEdgeTime: timeline.rightEdgeTime};
  }
  const addForCommand = (item: Drawing) =>
   addDrawing(positionCreation ? {drawing: item, positionCreation} : item);
  execute(new CreateDrawingCommand(addForCommand, removeDrawing, drawing));
 }, [addDrawing, canvasRef, ctxRef, execute, removeDrawing, toX]);
}
