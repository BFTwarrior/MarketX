import type { Candle } from "@/types";

export type ChartExportFormat = "unix" | "iso";
export const DEFAULT_CHART_EXPORT_FORMAT: ChartExportFormat = "unix";

const CHART_EXPORT_FORMAT_ORDER: readonly ChartExportFormat[] = ["iso", "unix"];

/** Move the keyboard highlight within the format list without wrapping at either end. */
export function moveChartExportFormatHighlight(
  current: ChartExportFormat,
  direction: "up" | "down",
): ChartExportFormat {
  const currentIndex = CHART_EXPORT_FORMAT_ORDER.indexOf(current);
  const offset = direction === "up" ? -1 : 1;
  const nextIndex = Math.max(0, Math.min(CHART_EXPORT_FORMAT_ORDER.length - 1, currentIndex + offset));
  return CHART_EXPORT_FORMAT_ORDER[nextIndex] ?? current;
}

/** Serialize the selected timestamp format without changing the market data. */
export function buildChartDataCsv(candles: readonly Candle[], format: ChartExportFormat): string {
  const rows = candles.map((candle) => [
    format === "unix" ? candle.time : new Date(candle.time * 1000).toISOString(),
    candle.open, candle.high, candle.low, candle.close, candle.volume,
  ].join(","));
  return ["time,open,high,low,close,volume", ...rows].join("\n");
}

/** Match the interval codes shown by the reference export chart selector. */
export function formatExportInterval(timeframe: string): string {
  if (/^\d+m$/.test(timeframe)) return timeframe.slice(0, -1);
  if (/^\d+h$/.test(timeframe)) return String(Number(timeframe.slice(0, -1)) * 60);
  return timeframe === "1D" ? "D" : timeframe;
}
