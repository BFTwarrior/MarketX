"use client";
import { useCallback, useEffect, useRef } from "react";
import type { Drawing } from "@/types";
export type DrawingRedrawScheduler = {
 markDirtyRef: React.MutableRefObject<() => void>; scheduleRedraw: () => void;
};
export function useDrawingRedrawScheduler(): DrawingRedrawScheduler {
 const markDirtyRef = useRef<() => void>(() => {});
 const scheduleRedraw = useCallback(() => markDirtyRef.current(), []);
 return {markDirtyRef, scheduleRedraw};
}
export function useDrawingRedrawInvalidation(
 markDirtyRef: React.RefObject<() => void>,
 state: {
  drawings: Drawing[]; visibleDrawings: Drawing[]; selectedDrawingId: string | null;
  selectedDrawingIds: Set<string>; drawColor: string; activeTool: Drawing["tool"];
  symbol: string; timeframe: string; marketContext: unknown; language: unknown;
  textEditDrawingId?: string;
 },
): void {
 const {drawings, visibleDrawings, selectedDrawingId, selectedDrawingIds,
  drawColor, activeTool, symbol, timeframe, marketContext, language, textEditDrawingId} = state;
 useEffect(() => { markDirtyRef.current(); }, [
  drawings, visibleDrawings, selectedDrawingId, selectedDrawingIds, drawColor,
  activeTool, symbol, timeframe, marketContext, language, textEditDrawingId,
 ]);
}
