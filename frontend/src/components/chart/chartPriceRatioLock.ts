import type { IChartApi } from "lightweight-charts";
import {
  chartPriceScale,
  chartPriceScaleVisibleRange,
  visiblePriceScaleSide,
  type ChartPriceScaleSide,
} from "./chartPriceScaleSide";

/**
 * TradingView's "Lock price to bar ratio".
 *
 * The lock is expressed as price units per bar: the visible price span divided
 * by the visible bar count. Lightweight Charts has no native equivalent, so the
 * ratio is captured from the live chart when the user enables the lock and then
 * re-applied whenever the time scale changes - zooming keeps the same
 * price-per-bar ratio instead of re-fitting the price axis.
 */
export function currentPriceToBarRatio(
  chart: IChartApi,
  side?: ChartPriceScaleSide,
): number | null {
  const scaleSide = side ?? visiblePriceScaleSide(chart);
  const priceRange = chartPriceScaleVisibleRange(chart, scaleSide);
  const bars = chart.timeScale().getVisibleLogicalRange();
  if (!priceRange || !bars) return null;
  const barSpan = bars.to - bars.from;
  const priceSpan = priceRange.to - priceRange.from;
  if (!Number.isFinite(barSpan) || barSpan <= 0) return null;
  if (!Number.isFinite(priceSpan) || priceSpan <= 0) return null;
  return priceSpan / barSpan;
}

/**
 * Re-fit the axis to `ratio` price units per bar, keeping the current centre.
 * Returns false when the chart has no usable range yet.
 */
export function applyPriceToBarRatio(
  chart: IChartApi,
  ratio: number,
  side?: ChartPriceScaleSide,
): boolean {
  if (!Number.isFinite(ratio) || ratio <= 0) return false;
  const scaleSide = side ?? visiblePriceScaleSide(chart);
  const priceScale = chartPriceScale(chart, scaleSide);
  const priceRange = chartPriceScaleVisibleRange(chart, scaleSide);
  const bars = chart.timeScale().getVisibleLogicalRange();
  if (!priceScale || !priceRange || !bars) return false;
  const barSpan = bars.to - bars.from;
  if (!Number.isFinite(barSpan) || barSpan <= 0) return false;
  const priceSpan = ratio * barSpan;
  if (!Number.isFinite(priceSpan) || priceSpan <= 0) return false;
  const center = (priceRange.from + priceRange.to) / 2;
  try {
    priceScale.setVisibleRange({
      from: center - priceSpan / 2,
      to: center + priceSpan / 2,
    });
    return true;
  } catch {
    return false;
  }
}
