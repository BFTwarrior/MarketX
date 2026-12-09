import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  pointAndFigureBoxes,
  pointAndFigureColumns,
  resolvePointAndFigureBoxSize,
} from "../../src/components/chart/runtime/nonTime/pointAndFigure";

function fromCloses(closes: readonly number[], spread = 0): Candle[] {
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    return {
      time: 1_700_000_000 + index * 60,
      open,
      high: Math.max(open, close) + spread,
      low: Math.min(open, close) - spread,
      close,
      volume: 100,
    };
  });
}

test("P&F opens one column and keeps adding boxes while price rises", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 101, 102, 103]), {
    boxSize: 1,
    reversal: 3,
  });
  assert.equal(columns.length, 1);
  assert.equal(columns[0].mark, "X");
  assert.equal(columns[0].boxCount, 4);
  assert.equal(columns[0].lowBox, 100);
  assert.equal(columns[0].highBox, 103);
});

test("P&F needs the full reversal box count before a new column starts", () => {
  // Rising 100 -> 105, then a 2-box dip: under a 3-box reversal nothing paints.
  const shallow = pointAndFigureColumns(fromCloses([100, 101, 102, 103, 104, 105, 103]), {
    boxSize: 1,
    reversal: 3,
  });
  assert.equal(shallow.length, 1);
  assert.equal(shallow[0].mark, "X");

  // A 3-box dip does open an O column.
  const reversed = pointAndFigureColumns(fromCloses([100, 101, 102, 103, 104, 105, 102]), {
    boxSize: 1,
    reversal: 3,
  });
  assert.equal(reversed.length, 2);
  assert.equal(reversed[1].mark, "O");
});

test("P&F marks alternate X and O across a zig-zag", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 104, 100, 104, 100]), {
    boxSize: 1,
    reversal: 3,
  });
  assert.ok(columns.length >= 3, `expected alternating columns, got ${columns.length}`);
  for (let i = 1; i < columns.length; i += 1) {
    assert.notEqual(columns[i].mark, columns[i - 1].mark);
  }
});

test("P&F columns advance one x slot each and carry 1-based indexes", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 104, 100, 104]), {
    boxSize: 1,
    reversal: 3,
  });
  columns.forEach((column, position) => assert.equal(column.index, position + 1));
});

test("P&F box size modes resolve like the other converters", () => {
  const candles = fromCloses([100, 102, 104], 0.5);
  assert.equal(resolvePointAndFigureBoxSize(candles, { boxSize: 2 }), 2);
  assert.equal(
    resolvePointAndFigureBoxSize(candles, { boxSize: 1, boxSizeType: "percentage" }),
    1.04, // 1% of 104
  );
  const atr = resolvePointAndFigureBoxSize(candles, { boxSize: 3, boxSizeType: "atr" });
  assert.ok(atr > 0);
});

test("P&F rejects a degenerate box size", () => {
  assert.deepEqual(pointAndFigureColumns([], { boxSize: 1 }), []);
  assert.deepEqual(pointAndFigureColumns(fromCloses([100, 101]), { boxSize: 0 }), []);
});

test("P&F boxes expand one entry per mark on its own row", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 101, 102]), {
    boxSize: 1,
    reversal: 3,
  });
  const boxes = pointAndFigureBoxes(columns);
  assert.equal(boxes.length, columns[0].boxCount);
  boxes.forEach((box, position) => {
    assert.equal(box.x, 0);
    assert.equal(box.row, position + 100);
    assert.equal(box.price, position + 100);
    assert.equal(box.mark, "X");
  });
});

// --- Regression: rows must use the RESOLVED box size ------------------------
// `pointAndFigureBoxes` used to divide by `options.boxSize`. In `atr` mode that
// option is a period and in `percentage` mode it is a percent, so every mark
// landed on a row of a grid that never matched the column that produced it.
// The box size now travels on the column; these assertions fail on the old code
// because the row numbers themselves are wrong, not merely the count.

test("P&F percentage mode lays rows out on the resolved grid", () => {
  const candles = fromCloses([100, 102, 104], 0.5);
  const percentOptions = { boxSize: 1, boxSizeType: "percentage" as const, reversal: 3 };
  const boxSize = resolvePointAndFigureBoxSize(candles, percentOptions);
  assert.equal(boxSize, 1.04); // 1% of the last close, NOT the raw option "1"

  const columns = pointAndFigureColumns(candles, percentOptions);
  assert.equal(columns[0].boxSize, boxSize);

  const boxes = pointAndFigureBoxes(columns);
  const rows = boxes.map((box) => box.row);
  // 100 / 1.04 -> row 96, 104 / 1.04 -> row 100. Dividing by "1" would give
  // rows 100..104 instead, which the assertions below reject.
  assert.equal(Math.min(...rows), 96);
  assert.equal(Math.max(...rows), 100);
  for (const box of boxes) assert.equal(box.price, box.row * boxSize);
});

test("P&F atr mode resolves the box size before laying out rows", () => {
  const candles = fromCloses([100, 102, 104], 0.5);
  const atrOptions = { boxSize: 7, boxSizeType: "atr" as const, reversal: 3 };
  const boxSize = resolvePointAndFigureBoxSize(candles, atrOptions);
  assert.equal(boxSize, 3); // the true-range average, not the period "7"
  assert.notEqual(boxSize, atrOptions.boxSize);

  const columns = pointAndFigureColumns(candles, atrOptions);
  assert.equal(columns[0].boxSize, boxSize);

  const boxes = pointAndFigureBoxes(columns);
  assert.equal(
    boxes.length,
    columns.reduce((total, column) => total + column.boxCount, 0),
  );
  for (const box of boxes) assert.equal(box.price, box.row * boxSize);
});

// --- Regression: columns come from the Source value (Close), not wick extremes
// TradingView's P&F settings doc says: "Source: Select which data point (e.g.,
// close) will be used for chart calculations. The default is 'Close'" and the
// projected bars are the only ones "based on current prices before the close".
// The converter used to walk every intrabar extreme (`intrabarPath`), so a bar
// whose close never moved could still open and flip whole columns on its wicks.

test("P&F ignores wick extremes when the close does not move", () => {
  // One bar: opens and closes at 100, wicks 95..105. Close never left its box,
  // so the whole series is a single seed box -- not a run of wick-driven flips.
  const columns = pointAndFigureColumns(fromCloses([100], 5), { boxSize: 1, reversal: 3 });
  assert.equal(columns.length, 1);
  assert.equal(columns[0].boxCount, 1);
});

test("P&F flat closes stay one column however wide the wicks are", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 100, 100], 5), {
    boxSize: 1,
    reversal: 3,
  });
  assert.equal(columns.length, 1);
  assert.equal(columns[0].mark, "X");
  assert.equal(columns[0].boxCount, 1);
});

test("P&F reads each bar's close, so wick swings cannot flip a column", () => {
  // Closes climb 100 -> 101 and hold; wicks span 97..106 the whole way.
  // Under Source = Close this is one X column of two boxes.
  const columns = pointAndFigureColumns(fromCloses([100, 101, 101], 3), {
    boxSize: 1,
    reversal: 3,
  });
  assert.equal(columns.length, 1);
  assert.equal(columns[0].mark, "X");
  assert.equal(columns[0].boxCount, 2);
});

test("P&F traditional mode keeps integer rows on the absolute box grid", () => {
  const candles = fromCloses([100, 101, 102, 103]);
  const columns = pointAndFigureColumns(candles, { boxSize: 1, reversal: 3 });
  assert.equal(columns[0].boxSize, 1);
  const boxes = pointAndFigureBoxes(columns);
  assert.deepEqual(
    boxes.map((box) => [box.row, box.price]),
    [
      [100, 100],
      [101, 101],
      [102, 102],
      [103, 103],
    ],
  );
});

// --- Wiring blocker, recorded rather than "fixed" here ----------------------
// `pointAndFigureBoxes` stamps every mark in a column with that column's
// `sourceTime`. Lightweight Charts rejects a series whose time values repeat,
// so the projection layer must spread one column's marks over unique slots
// before they reach a series. That projection lives in the SHARED
// `nonTimeStyleProjection.ts`, which this task must not edit; the assertion
// below pins the current contract so the wiring work has a failing reference.

test("P&F boxes carry the column's source time, so a column repeats one timestamp", () => {
  const columns = pointAndFigureColumns(fromCloses([100, 105, 100, 108]), {
    boxSize: 1,
    reversal: 3,
  });
  const boxes = pointAndFigureBoxes(columns);

  const times = boxes.map((box) => box.time);
  assert.ok(boxes.length > columns.length, "expected several marks per column");
  assert.ok(
    new Set(times).size < times.length,
    "expected repeated timestamps until the shared projection de-duplicates them",
  );
  // Every mark in one column shares that column's sourceTime -- the projection
  // layer is what has to give each x slot its own unique time.
  const firstColumnBoxes = boxes.filter((box) => box.x === 0);
  assert.equal(new Set(firstColumnBoxes.map((box) => box.time)).size, 1);
});