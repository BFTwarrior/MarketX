import type {
  IChartApi,
  IPriceScaleApi,
  IRange,
  ISeriesApi,
  SeriesType,
} from "lightweight-charts";
import type { ChartSettings } from "@/store/chartSettingsModel";
import { PRICE_SCALE_MIN_WIDTH } from "./chartVisualProfile";

export type ChartPriceScaleSide = "left" | "right";

/**
 * The price scale that owns the main pane for the configured axis placement.
 *
 * Lightweight Charts only paints a default price scale when it is `visible`
 * *and* has at least one attached data source (`PaneModel._internal_defaultPriceScale`).
 * Toggling `leftPriceScale.visible` therefore is not enough to move the axis:
 * the main pane series must be re-attached to the `left` scale, otherwise the
 * left axis renders as an empty 74px strip and the price labels disappear.
 */
export function chartPriceScaleSide(
  axisPosition: ChartSettings["scales"]["axisPosition"],
): ChartPriceScaleSide {
  return axisPosition === "left" ? "left" : "right";
}

/** Safe accessor: Lightweight Charts throws while a scale is being reallocated. */
export function chartPriceScale(
  chart: IChartApi,
  side: ChartPriceScaleSide,
  paneIndex = 0,
): IPriceScaleApi | null {
  try {
    return chart.priceScale(side, paneIndex);
  } catch {
    return null;
  }
}

/** Rendered axis width, or 0 when the scale is hidden or not yet allocated. */
export function chartPriceScaleRawWidth(
  chart: IChartApi,
  side: ChartPriceScaleSide,
  paneIndex = 0,
): number {
  try {
    const width = chart.priceScale(side, paneIndex).width();
    return Number.isFinite(width) && width > 0 ? width : 0;
  } catch {
    return 0;
  }
}

function rawPriceScaleWidth(
  chart: IChartApi,
  side: ChartPriceScaleSide,
  paneIndex: number,
): number {
  return chartPriceScaleRawWidth(chart, side, paneIndex);
}

/**
 * Runtime detection of the axis the user actually sees. A hidden scale reports
 * width 0, so the visible side wins without plumbing settings into gestures
 * that only receive the chart instance.
 */
export function visiblePriceScaleSide(
  chart: IChartApi,
  paneIndex = 0,
): ChartPriceScaleSide {
  const left = rawPriceScaleWidth(chart, "left", paneIndex);
  const right = rawPriceScaleWidth(chart, "right", paneIndex);
  return left > right ? "left" : "right";
}

/** Safe width read: the axis can be unallocated for one layout frame mid-switch. */
export function chartPriceScaleWidth(
  chart: IChartApi,
  side: ChartPriceScaleSide,
  paneIndex = 0,
): number {
  const width = rawPriceScaleWidth(chart, side, paneIndex);
  return width > 0 ? width : PRICE_SCALE_MIN_WIDTH;
}

export function chartPriceScaleVisibleRange(
  chart: IChartApi,
  side: ChartPriceScaleSide,
  paneIndex = 0,
): IRange<number> | null {
  try {
    return chart.priceScale(side, paneIndex).getVisibleRange();
  } catch {
    return null;
  }
}

/**
 * Re-attach a main-pane series to the active price scale. Lightweight Charts
 * performs the move itself (`Series.applyOptions` → `moveSeriesToScale`) and
 * skips it when the id is unchanged, so this is safe to call every render pass.
 */
export function attachSeriesToPriceScale<T extends SeriesType>(
  series: ISeriesApi<T>,
  side: ChartPriceScaleSide,
): void {
  try {
    series.applyOptions({ priceScaleId: side });
  } catch {
    // A series removed between render and effect must not break the frame.
  }
}
