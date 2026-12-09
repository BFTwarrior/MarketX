import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  renkoBricks,
  renkoBoxes,
  resolveRenkoBrickSize,
  averageTrueRange,
} from "../../src/components/chart/runtime/nonTime/renko";

/** Build a candle from a close path; open = previous close, so the series is continuous. */
function fromCloses(closes: readonly number[], step = 1): Candle[] {
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    return {
      time: 1_700_000_000 + index * 60,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 100 + step,
    };
  });
}

test("renko paints nothing until price clears one full brick", () => {
  // Moves of 0.9 brick never paint; 1.0 brick paints exactly one.
  const bricks = renkoBricks(fromCloses([100, 100.9, 100.4, 100.95, 101.0]), {
    brickSize: 1,
    reversalBricks: 1,
    useHighLow: false,
  });
  assert.equal(bricks.length, 1);
  assert.equal(bricks[0].open, 100);
  assert.equal(bricks[0].close, 101);
  assert.equal(bricks[0].direction, 1);
});

test("renko bricks are equal-sized non-overlapping boxes", () => {
  const bricks = renkoBricks(fromCloses([100, 103, 104, 105, 106]), {
    brickSize: 1,
    reversalBricks: 1,
    useHighLow: false,
  });
  assert.ok(bricks.length >= 3, `expected several bricks, got ${bricks.length}`);
  for (const brick of bricks) {
    assert.equal(Math.abs(brick.close - brick.open), 1);
    assert.equal(brick.direction, 1);
  }
  // Consecutive bricks chain: each opens exactly where the previous closed.
  for (let i = 1; i < bricks.length; i += 1) {
    assert.equal(bricks[i].open, bricks[i - 1].close);
  }
});

test("renko needs the full reversal count before the trend flips", () => {
  // Up to 104 (bricks at 101..104), then down. With reversalBricks = 2 the
  // first 1-brick drop must not paint; a 2-brick drop must.
  const twoBrick = renkoBricks(fromCloses([100, 101, 102, 103, 104, 103]), {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: false,
  });
  assert.equal(twoBrick.every((brick) => brick.direction === 1), true);

  const reversed = renkoBricks(fromCloses([100, 101, 102, 103, 104, 102]), {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: false,
  });
  assert.equal(reversed.some((brick) => brick.direction === -1), true);
});

test("renko brick index is 1-based and monotonically increasing", () => {
  const bricks = renkoBricks(fromCloses([100, 105, 98, 106, 97]), {
    brickSize: 1,
    reversalBricks: 1,
  });
  bricks.forEach((brick, position) => assert.equal(brick.index, position + 1));
});

test("renko ATR mode derives the brick size from true range", () => {
  const candles = fromCloses([100, 102, 101, 103, 102, 104]);
  const atr = averageTrueRange(candles, 5);
  assert.ok(atr > 0);
  const resolved = resolveRenkoBrickSize(candles, { brickSize: 5, brickSizeType: "atr" });
  assert.equal(resolved, atr);
});

test("renko percentage mode scales the brick with the last close", () => {
  const candles = fromCloses([100, 110, 120]);
  const resolved = resolveRenkoBrickSize(candles, { brickSize: 2, brickSizeType: "percentage" });
  assert.equal(resolved, 2.4); // 2% of 120
});

/** Flat closes with a fixed true range per bar, so ATR is exactly the mean range. */
function rangeCandles(ranges: readonly number[]): Candle[] {
  return ranges.map((tr, index) => ({
    time: 1_700_000_000 + index * 60,
    open: 100,
    high: 100 + tr / 2,
    low: 100 - tr / 2,
    close: 100,
    volume: 100,
  }));
}

test("renko ATR mode defaults to TradingView's 14-period look-back", () => {
  // Fifteen quiet bars, then five wide ones. ATR(14) covers the last 14 bars:
  // nine quiet (1) and five wide (3).
  const candles = rangeCandles([...Array(15).fill(1), ...Array(5).fill(3)]);
  const resolved = resolveRenkoBrickSize(candles, { brickSizeType: "atr" });
  assert.ok(Math.abs(resolved - 24 / 14) < 1e-9, `got ${resolved}`);
  const short = resolveRenkoBrickSize(candles, { brickSizeType: "atr", brickSize: 5 });
  assert.equal(short, 3);
});

test("renko percentage mode defaults to TradingView's 1%", () => {
  const candles = fromCloses([100, 110, 120]);
  assert.equal(resolveRenkoBrickSize(candles, { brickSizeType: "percentage" }), 1.2);
});

test("renko wicks follow TradingView's high-on-down / low-on-up asymmetry", () => {
  // TradingView: "High wicks will only appear on bricks that move down, and Low
  // wicks will only appear on bricks that move up."
  const candles: Candle[] = [
    { time: 1_700_000_000, open: 100, high: 100, low: 100, close: 100, volume: 1 },
    // Rallies one box: the first (up) brick.
    { time: 1_700_000_060, open: 100, high: 101.5, low: 100, close: 101, volume: 1 },
    // Swings back up to 101.5 — one box above the up brick's open, under the two
    // boxes a reversal needs — then falls far enough to paint a down brick.
    { time: 1_700_000_120, open: 101, high: 101.5, low: 99, close: 99.4, volume: 1 },
  ];
  const bricks = renkoBricks(candles, {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: true,
  });
  const up = bricks.filter((brick) => brick.direction === 1);
  const down = bricks.filter((brick) => brick.direction === -1);
  assert.ok(up.length >= 1 && down.length >= 1);
  for (const brick of up) assert.equal(brick.wickHigh, undefined);
  for (const brick of down) assert.equal(brick.wickLow, undefined);
  // The swing that never turned the chart is kept as the down brick's high wick.
  assert.equal(down[0].wickHigh, 101.5);
});

test("renko close source takes wicks from closes, never from bar extremes", () => {
  // Same bricks either way, but the middle bar's 101.9 high is only visible to
  // the OHLC source: the close source sees the closes 100, 101, 99.
  const candles: Candle[] = [
    { time: 1_700_000_000, open: 100, high: 100, low: 100, close: 100, volume: 1 },
    { time: 1_700_000_060, open: 100, high: 101.9, low: 100, close: 101, volume: 1 },
    { time: 1_700_000_120, open: 101, high: 101.2, low: 98.5, close: 99, volume: 1 },
  ];
  const closeSource = renkoBricks(candles, { brickSize: 1, reversalBricks: 2 });
  const downClose = closeSource.filter((brick) => brick.direction === -1);
  assert.ok(downClose.length >= 1);
  assert.equal(downClose[0].wickHigh, undefined);

  const ohlcSource = renkoBricks(candles, {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: true,
  });
  const downOhlc = ohlcSource.filter((brick) => brick.direction === -1);
  assert.ok(downOhlc.length >= 1);
  assert.equal(downOhlc[0].wickHigh, 101.9);
});

test("renko rejects a degenerate brick size instead of looping forever", () => {
  assert.deepEqual(renkoBricks(fromCloses([100, 101]), { brickSize: 0 }), []);
  assert.deepEqual(renkoBricks([], { brickSize: 1 }), []);
  assert.deepEqual(renkoBricks(fromCloses([100, 101]), { brickSize: Number.NaN }), []);
});

test("renko boxes are OHLC views over the brick bodies", () => {
  const bricks = renkoBricks(fromCloses([100, 101, 102]), {
    brickSize: 1,
    reversalBricks: 1,
  });
  const boxes = renkoBoxes(bricks);
  assert.equal(boxes.length, bricks.length);
  boxes.forEach((box, position) => {
    assert.equal(box.high, Math.max(bricks[position].open, bricks[position].close));
    assert.equal(box.low, Math.min(bricks[position].open, bricks[position].close));
  });
});

test("renko high/low mode reacts to wicks that closes never show", () => {
  // A candle whose close returns to 100 but whose high reaches 101.5.
  const wick: Candle[] = [
    { time: 1, open: 100, high: 100, low: 100, close: 100, volume: 1 },
    { time: 2, open: 100, high: 101.5, low: 99.6, close: 100.2, volume: 1 },
  ];
  const closeOnly = renkoBricks(wick, { brickSize: 1, reversalBricks: 1, useHighLow: false });
  const withWicks = renkoBricks(wick, { brickSize: 1, reversalBricks: 1, useHighLow: true });
  assert.equal(closeOnly.length, 0);
  assert.ok(withWicks.length >= 1);
});

// --- Source semantics --------------------------------------------------------
// TradingView's Renko help page separates Source into Close and OHLC. The close
// source places at most ONE brick per close ("if the price closes between $56
// and $58, this new brick will be placed at $56"); the OHLC source walks the
// bar's own path, so one bar can paint several bricks. The multi-brick tests
// below therefore drive the OHLC source.

test("renko close source places one brick per close, even across a gap", () => {
  const bricks = renkoBricks(fromCloses([100, 105]), { brickSize: 1, reversalBricks: 1 });
  assert.deepEqual(
    bricks.map((brick) => [brick.open, brick.close]),
    [[100, 101]],
  );
});

test("renko close source keeps catching up on later closes", () => {
  const bricks = renkoBricks(fromCloses([100, 105, 106, 107]), {
    brickSize: 1,
    reversalBricks: 1,
  });
  assert.deepEqual(
    bricks.map((brick) => brick.close),
    [101, 102, 103],
  );
});

test("renko OHLC source paints every brick a single bar covers", () => {
  // One candle jumps five bricks: five bricks, not one.
  const bricks = renkoBricks(fromCloses([100, 105]), {
    brickSize: 1,
    reversalBricks: 1,
    useHighLow: true,
  });
  assert.deepEqual(
    bricks.map((brick) => [brick.open, brick.close, brick.direction]),
    [
      [100, 101, 1],
      [101, 102, 1],
      [102, 103, 1],
      [103, 104, 1],
      [104, 105, 1],
    ],
  );
});

test("renko OHLC source paints every brick of a gap down as well", () => {
  const bricks = renkoBricks(fromCloses([100, 95]), {
    brickSize: 1,
    reversalBricks: 1,
    useHighLow: true,
  });
  assert.deepEqual(
    bricks.map((brick) => [brick.open, brick.close]),
    [
      [100, 99],
      [99, 98],
      [98, 97],
      [97, 96],
      [96, 95],
    ],
  );
});

test("renko OHLC source paints the full reversal displacement", () => {
  // Up 100 -> 104 is four bricks; the two-brick drop must paint two down bricks.
  const bricks = renkoBricks(fromCloses([100, 104, 102]), {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: true,
  });
  const down = bricks.filter((brick) => brick.direction === -1);
  assert.deepEqual(
    down.map((brick) => [brick.open, brick.close]),
    [
      [104, 103],
      [103, 102],
    ],
  );
});

test("renko OHLC reversal that overshoots paints every brick of the move", () => {
  // 104 -> 99 is a five-brick drop; the 2-brick gate opens it, then all five paint.
  const bricks = renkoBricks(fromCloses([100, 104, 99]), {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: true,
  });
  const down = bricks.filter((brick) => brick.direction === -1);
  assert.equal(down.length, 5);
  assert.deepEqual(
    down.map((brick) => brick.close),
    [103, 102, 101, 100, 99],
  );
});

test("renko multi-brick bricks stay contiguous and one brick tall", () => {
  const bricks = renkoBricks(fromCloses([100, 105, 98, 106, 95]), {
    brickSize: 1,
    reversalBricks: 2,
    useHighLow: true,
  });
  assert.ok(bricks.length >= 8, `expected a long run, got ${bricks.length}`);
  for (let i = 1; i < bricks.length; i += 1) {
    assert.equal(bricks[i].open, bricks[i - 1].close);
  }
  for (const brick of bricks) assert.equal(Math.abs(brick.close - brick.open), 1);
  for (const brick of bricks) assert.equal(brick.index >= 1, true);
});