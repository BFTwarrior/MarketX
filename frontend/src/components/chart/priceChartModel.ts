import {
  type AutoscaleInfoProvider,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type LogicalRange,
  type Time,
  type WhitespaceData,
} from "lightweight-charts";
import type { BandFillData, BandFillSeriesOptions } from "./runtime/customSeries/bandFillSeries";
import type { Candle, IndicatorSeries } from "@/types";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { RealtimeSeriesUpdatePlan } from "@/services/market-data/candleSeries";
import { RIGHT_OFFSET_BARS, crosshairOptions, volumeAutoscaleInfo } from "./chartVisualProfile";
import { chartPriceScaleWidth } from "./chartPriceScaleSide";
import type { ChartViewportController } from "./chartViewportController";
import { initialReplayLogicalRange, latestReplayLogicalRange } from "./replayViewport";

/**
 * Pure helpers and view types for the price chart.
 *
 * Everything here is free of React state and of chart-instance identity, so it
 * can be unit-reasoned about on its own. The chart component imports them; they
 * never reach back into it.
 */

export type IndicatorSeriesApi =
  | ISeriesApi<"Line">
  | ISeriesApi<"Histogram">
  | ISeriesApi<"Baseline">
  | ISeriesApi<"Custom", Time, BandFillData | WhitespaceData<Time>, BandFillSeriesOptions>;

/** A script-drawn text label projected to pane pixels. */
export type ProjectedIndicatorLabel = {
  key: string;
  text: string;
  color: string;
  backgroundColor?: string;
  style?: string;
  tooltip?: string;
  x: number;
  y: number;
};

/** Everything the current-price tag needs for one paint. */
export type CurrentPriceMarkerState = {
  price: number;
  color: string;
  countdown: string | null;
  priceScaleWidth: number;
  priceScalePosition: "left" | "right";
};

/**
 * The crosshair is the only chart option that depends on the active drawing
 * tool: persistent tools and the two cursor aids keep TradingView's crosshair
 * lines, the plain arrow cursor hides them.
 */
export function drawingCursorCrosshairOptions(
  theme: Parameters<typeof crosshairOptions>[0],
  tool: ReturnType<typeof getDrawingToolManifestEntry>["id"],
) {
  const base = crosshairOptions(theme);
  const showLines =
    getDrawingToolManifestEntry(tool).persistent ||
    tool === "crosshair" ||
    tool === "dotCursor";
  return {
    ...base,
    vertLine: { ...base.vertLine, visible: showLines },
    horzLine: { ...base.horzLine, visible: showLines },
  };
}

export function keepLatestBarInView(
  chart: IChartApi,
  viewport: ChartViewportController,
  dataLength: number,
) {
  const timeScale = chart.timeScale();
  const next = latestReplayLogicalRange(
    dataLength,
    timeScale.getVisibleLogicalRange(),
    RIGHT_OFFSET_BARS,
  );
  if (next) viewport.setLogicalRange(next, "replay-realign");
}

export function initializeReplaySessionViewport(
  viewport: ChartViewportController,
  dataLength: number,
) {
  const next = initialReplayLogicalRange(dataLength, RIGHT_OFFSET_BARS);
  if (next) viewport.setLogicalRange(next, "replay-realign");
}

export function indicatorSeriesAutoscaleOptions(
  series: IndicatorSeries,
  getVolumeCeiling: () => number | undefined,
) {
  if (series.type !== "histogram" || series.valueFormat !== "volume") return {};
  const autoscaleInfoProvider: AutoscaleInfoProvider = (original) =>
    volumeAutoscaleInfo(original(), getVolumeCeiling());
  return { autoscaleInfoProvider };
}

export function indicatorStructureSignature(series: readonly IndicatorSeries[]) {
  return series.map((item) => `${item.key}:${item.type ?? "line"}`).join("|");
}

export function indicatorStyleSignature(series: IndicatorSeries) {
  return [
    series.color,
    series.lineWidth ?? "",
    series.lineStyle ?? "",
    series.baseValue ?? "",
    series.fillBelowBase ?? "",
    series.lineVisible ?? "",
    series.lastValueVisible ?? "",
    series.precision ?? "",
    series.valueFormat ?? "",
  ].join(":");
}

export function labelBackground(color: string | undefined): string {
  return color || "rgba(8, 12, 18, 0.72)";
}

export function labelBackgroundIsTransparent(color: string | undefined): boolean {
  if (!color) return false;
  if (color.trim().toLowerCase() === "transparent") return true;
  const transparentRgba = color.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/i);
  return transparentRgba != null && Number(transparentRgba[1]) < 0.08;
}

export function rebuildCandleLookup(candles: readonly Candle[]): Map<number, Candle> {
  return new Map(candles.map((candle) => [candle.time, candle]));
}

export function updateCandleLookup(
  lookup: Map<number, Candle>,
  candles: readonly Candle[],
  updatePlan: RealtimeSeriesUpdatePlan,
): Map<number, Candle> {
  if (candles.length === 0) return new Map();
  if (updatePlan === "update-latest") {
    const last = candles[candles.length - 1];
    lookup.set(last.time, last);
    return lookup;
  }
  if (updatePlan === "append") {
    const penult = candles[candles.length - 2];
    const last = candles[candles.length - 1];
    if (penult) lookup.set(penult.time, penult);
    lookup.set(last.time, last);
    return lookup;
  }
  return rebuildCandleLookup(candles);
}

export function logicalRangeAfterDataReplacement(
  range: LogicalRange | null,
  previous: readonly Candle[],
  next: readonly Candle[],
): LogicalRange | null {
  if (!range || previous.length === 0 || next.length === 0) return null;
  const previousFirstTime = previous[0]?.time;
  if (previousFirstTime == null) return range;
  const nextIndexOfPreviousFirst = next.findIndex((candle) => candle.time === previousFirstTime);
  if (nextIndexOfPreviousFirst < 0) return null;
  if (nextIndexOfPreviousFirst === 0) return range;
  return {
    from: (Number(range.from) + nextIndexOfPreviousFirst) as Logical,
    to: (Number(range.to) + nextIndexOfPreviousFirst) as Logical,
  };
}

/**
 * Lightweight Charts can briefly have no allocated axis while a price scale is
 * being moved between sides. Its width() API throws in that transition; keep
 * React effects and context-menu hit testing alive until the next layout.
 */
export function readPriceScaleWidth(chart: IChartApi, position: "left" | "right"): number {
  return chartPriceScaleWidth(chart, position);
}
