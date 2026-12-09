/**
 * Binance REST kline fallback.
 *
 * `wss://stream.binance.com` is blocked on some networks even though
 * `https://data-api.binance.vision` stays reachable. When the socket is
 * unavailable the provider polls this endpoint instead, so the newest candle
 * keeps advancing (and the bar countdown keeps resetting) instead of freezing on
 * the last REST-loaded bar.
 */
import type { MarketCandle } from "@/types/marketData";

export const BINANCE_REST_KLINES_URL =
  "https://data-api.binance.vision/api/v3/klines";
/** Poll cadence while the socket is unavailable. */
export const BINANCE_REST_FALLBACK_INTERVAL_MS = 5_000;
/** The open bar plus the previous closed bar are enough to advance the chart. */
export const BINANCE_REST_FALLBACK_LIMIT = 2;

/** Raw REST row: `[openTime, open, high, low, close, volume, closeTime, …]`. */
export type BinanceRestKlineRow = readonly unknown[];

/**
 * Map one REST kline row onto the unified candle model. Returns null for rows
 * that are too short or carry non-numeric prices, so a malformed payload can
 * never replace a good candle on the chart.
 */
export function binanceRestKlineToCandle(
  row: BinanceRestKlineRow,
  nowMs: number,
): MarketCandle | null {
  if (!Array.isArray(row) || row.length < 7) return null;
  const openTime = Number(row[0]);
  const closeTime = Number(row[6]);
  const open = Number(row[1]);
  const high = Number(row[2]);
  const low = Number(row[3]);
  const close = Number(row[4]);
  const volume = Number(row[5]);
  if (![openTime, closeTime, open, high, low, close].every(Number.isFinite)) {
    return null;
  }
  return {
    time: Math.floor(openTime / 1000),
    open,
    high,
    low,
    close,
    volume: Number.isFinite(volume) ? volume : 0,
    closed: closeTime < nowMs,
  };
}
