import type {
  CustomData,
  CustomSeriesOptions,
  CustomSeriesPricePlotValues,
  CustomSeriesWhitespaceData,
  IRange,
  LineStyle,
  LineWidth,
  PriceLineSource,
  UTCTimestamp,
} from "lightweight-charts";

export interface HlcBarData extends CustomData<UTCTimestamp> {
  high: number;
  low: number;
  close: number;
}

/**
 * Mirrors lightweight-charts v5 `customSeriesDefaultOptions` without importing
 * ESM runtime values so pure Node CommonJS tests can evaluate series views.
 */
export const BASE_CUSTOM_SERIES_OPTIONS: CustomSeriesOptions = {
  title: "",
  visible: true,
  hitTestTolerance: 3,
  lastValueVisible: true,
  priceLineVisible: true,
  priceLineSource: 0 as PriceLineSource,
  priceLineWidth: 1 as LineWidth,
  priceLineColor: "",
  priceLineStyle: 2 as LineStyle,
  baseLineVisible: true,
  baseLineWidth: 1 as LineWidth,
  baseLineColor: "#B2B5BE",
  baseLineStyle: 0 as LineStyle,
  priceFormat: {
    type: "price",
    precision: 2,
    minMove: 0.01,
  },
  color: "#2962ff",
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Checks whether a custom data row lacks finite high/low/close values. */
export function isHlcBarWhitespace(
  data: HlcBarData | CustomSeriesWhitespaceData<UTCTimestamp>,
): data is CustomSeriesWhitespaceData<UTCTimestamp> {
  const candidate = data as Partial<HlcBarData>;
  return (
    !isFiniteNumber(candidate.high) ||
    !isFiniteNumber(candidate.low) ||
    !isFiniteNumber(candidate.close)
  );
}

/** Exposes [high, low, close] so lightweight-charts autoscales and tracks last close. */
export function hlcPriceValueBuilder(plotRow: HlcBarData): CustomSeriesPricePlotValues {
  return [plotRow.high, plotRow.low, plotRow.close];
}

/** Resolves half-open [from, to) bar bounds with optional context bar padding. */
export function resolveVisibleBounds(
  barCount: number,
  visibleRange: IRange<number> | null,
  padding = 0,
): { from: number; to: number } | null {
  if (barCount <= 0 || visibleRange === null) {
    return null;
  }
  const from = Math.max(0, Math.floor(visibleRange.from) - padding);
  const to = Math.min(barCount, Math.ceil(visibleRange.to) + padding);
  return from < to ? { from, to } : null;
}

/** Picks a non-empty color string or falls back to the provided default. */
export function resolveSeriesColor(value: string | undefined, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}
