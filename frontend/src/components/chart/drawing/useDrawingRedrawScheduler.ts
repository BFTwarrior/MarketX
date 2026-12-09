"use client";

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Drawing } from "@/types";

export type DrawingRedrawDependencies = {
  drawings: Drawing[];
  visibleDrawings: Drawing[];
  selectedDrawingId: string | null;
  selectedDrawingIds: Set<string>;
  drawColor: string;
  activeTool: Drawing["tool"];
  symbol: string;
  timeframe: string;
  marketContext: unknown;
  language: string;
  textEditDrawingId: string | undefined;
};

export function useDrawingRedrawScheduler() {
  const markDirtyRef = useRef<() => void>(() => {});
  const scheduleRedraw = useCallback(() => {
    markDirtyRef.current();
  }, []);

  return { markDirtyRef, scheduleRedraw };
}

export function useDrawingRedrawInvalidation(
  markDirtyRef: RefObject<() => void>,
  dependencies: DrawingRedrawDependencies,
) {
  useEffect(() => {
    markDirtyRef.current();
  }, [
    dependencies.drawings,
    dependencies.visibleDrawings,
    dependencies.selectedDrawingId,
    dependencies.selectedDrawingIds,
    dependencies.drawColor,
    dependencies.activeTool,
    dependencies.symbol,
    dependencies.timeframe,
    dependencies.marketContext,
    dependencies.language,
    dependencies.textEditDrawingId,
  ]);
}

export type DrawingRedrawScheduler = ReturnType<typeof useDrawingRedrawScheduler>;
