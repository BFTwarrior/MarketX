import type { Candle } from "@/types";

/**
 * Expand one OHLC candle into the price path the non-time converters walk.
 *
 * Renko bricks, Range bars and Point & Figure boxes are tick-driven in
 * TradingView: the element is filled the moment price *touches* the level,
 * intrabar. This feed only carries OHLC, so the true tick order inside a candle
 * is unknown and has to be reconstructed. The reconstruction used here is the
 * conventional direction-first path:
 *
 * - bullish candle (close >= open): open -> low -> high -> close
 * - bearish candle (close <  open): open -> high -> low -> close
 *
 * Walking the candle's own extreme before its close is what lets a Range bar
 * close exactly when its range fills instead of only at candle closes. It is an
 * assumption, not a measurement: with real tick data the two orders differ
 * whenever a candle spans both sides of a level. Every converter that uses this
 * path documents the assumption in its own output contract.
 */
export function intrabarPath(candle: Candle): number[] {
  return candle.close >= candle.open
    ? [candle.open, candle.low, candle.high, candle.close]
    : [candle.open, candle.high, candle.low, candle.close];
}

/**
 * Walk every candle of a series in intrabar order.
 *
 * Each emitted point carries the index and open time of the source candle so a
 * finished element can report which bar completed it — the non-time chart still
 * needs a timestamp for the crosshair and the data window.
 */
export interface IntrabarPoint {
  price: number;
  sourceIndex: number;
  sourceTime: number;
}

export function* intrabarPoints(candles: readonly Candle[]): Generator<IntrabarPoint> {
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    const path = intrabarPath(candle);
    for (const price of path) {
      yield { price, sourceIndex: index, sourceTime: candle.time };
    }
  }
}
