"use client";

import { useCallback } from "react";
import type { RefObject } from "react";
import type { ChartCtx } from "../ChartContext";
import { visiblePriceScaleSide } from "../chartPriceScaleSide";

export type DrawingViewportArea = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export function useDrawingViewportActions(
  ctxRef: RefObject<ChartCtx | null>,
) {
  const zoomToArea = useCallback((area: DrawingViewportArea) => {
    const chart = ctxRef.current?.chart;
    if (!chart) return;
    const timeScale = chart.timeScale();
    const visibleLogical = timeScale.getVisibleLogicalRange();
    const leftLogical = timeScale.coordinateToLogical(area.left);
    const rightLogical = timeScale.coordinateToLogical(area.right);
    if (
      visibleLogical &&
      leftLogical != null &&
      rightLogical != null &&
      Math.abs(rightLogical - leftLogical) >= 1
    ) {
      timeScale.setVisibleLogicalRange({
        from: Math.min(leftLogical, rightLogical),
        to: Math.max(leftLogical, rightLogical),
      });
    }
    const series = ctxRef.current?.candleSeries;
    if (!series) return;
    const topPrice = series.coordinateToPrice(area.top);
    const bottomPrice = series.coordinateToPrice(area.bottom);
    if (topPrice != null && bottomPrice != null && Math.abs(bottomPrice - topPrice) > 0) {
      chart.priceScale(visiblePriceScaleSide(chart)).setVisibleRange({
        from: Math.min(topPrice, bottomPrice),
        to: Math.max(topPrice, bottomPrice),
      });
    }
  }, [ctxRef]);

  return { zoomToArea };
}
