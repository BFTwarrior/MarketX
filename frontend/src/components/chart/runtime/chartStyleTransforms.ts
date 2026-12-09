import type {
  CandlestickData,
  LineData,
  UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/types";

/**
 * Pure data transforms shared by the TradingView-style renderer and its tests.
 * Type-only chart imports keep the CommonJS unit-test build independent from
 * Lightweight Charts' ESM-only runtime package.
 */
export function heikinAshi(candles: Candle[]): CandlestickData<UTCTimestamp>[] {
  const out: CandlestickData<UTCTimestamp>[] = [];
  let prevOpen = 0;
  let prevClose = 0;
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const close = (c.open + c.high + c.low + c.close) / 4;
    const open = i === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2;
    const high = Math.max(c.high, open, close);
    const low = Math.min(c.low, open, close);
    out.push({ time: c.time as UTCTimestamp, open, high, low, close });
    prevOpen = open;
    prevClose = close;
  }
  return out;
}

export function toCandles(candles: Candle[]): CandlestickData<UTCTimestamp>[] {
  return candles.map((c) => ({
    time: c.time as UTCTimestamp,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
  }));
}

export function toLine(candles: Candle[]): LineData<UTCTimestamp>[] {
  return candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close }));
}

/**
 * TradingView's line-chart gradient maps the visible low to the cyan stop and
 * the visible high to the magenta stop. Lightweight Charts accepts a color on
 * each line data item, so colour each close against the current visible range.
 */
export function toGradientLine(
  candles: Candle[],
  visibleFrom: number,
  visibleTo: number,
  lowColor = "#00bce5",
  highColor = "#d500f9",
): LineData<UTCTimestamp>[] {
  if (candles.length === 0) return [];
  const first = Math.max(0, Math.min(candles.length - 1, Math.floor(visibleFrom)));
  const last = Math.max(first, Math.min(candles.length - 1, Math.ceil(visibleTo)));
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let index = first; index <= last; index += 1) {
    min = Math.min(min, candles[index].close);
    max = Math.max(max, candles[index].close);
  }
  const low = parseHexColor(lowColor);
  const high = parseHexColor(highColor);
  const span = max - min;
  return candles.map((candle) => {
    const ratio = span === 0 ? 0.5 : Math.max(0, Math.min(1, (candle.close - min) / span));
    const color = `#${low.map((channel, index) =>
      Math.round(channel + (high[index] - channel) * ratio).toString(16).padStart(2, "0"),
    ).join("")}`;
    return { time: candle.time as UTCTimestamp, value: candle.close, color };
  });
}

function parseHexColor(color: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) throw new Error(`Expected a 6-digit hex color, received ${color}`);
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return color;
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
