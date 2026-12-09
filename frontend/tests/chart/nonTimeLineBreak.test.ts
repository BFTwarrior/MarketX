import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  lineBreakLines,
  lineBreakSegments,
} from "../../src/components/chart/runtime/nonTime/lineBreak";

function fromCloses(closes: readonly number[]): Candle[] {
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    return {
      time: 1_700_000_000 + index * 60,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 100,
    };
  });
}

test("line break opens with a line on the first close that leaves the anchor", () => {
  const lines = lineBreakLines(fromCloses([100, 100.1]), { lineCount: 3 });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].from, 100);
  assert.equal(lines[0].to, 100.1);
  assert.equal(lines[0].direction, 1);

  // A series that never moves paints nothing at all.
  assert.deepEqual(lineBreakLines(fromCloses([100, 100, 100])), []);
});

test("line break continues up one line per new high", () => {
  const lines = lineBreakLines(fromCloses([100, 101, 102, 103, 104]), { lineCount: 3 });
  assert.equal(lines.length, 4);
  assert.equal(lines.every((line) => line.direction === 1), true);
});

test("line break lines form a connected staircase", () => {
  const lines = lineBreakLines(fromCloses([100, 101, 102, 103, 104]), { lineCount: 3 });
  for (let i = 1; i < lines.length; i += 1) {
    assert.equal(lines[i].from, lines[i - 1].to, `line ${i} must start where line ${i - 1} ended`);
    // Same-direction continuations touch at exactly one price, never overlap.
    assert.equal(lines[i].low, lines[i - 1].high);
  }
});

test("line break needs the full N-line break before reversing", () => {
  // Rising 100 -> 106 gives lines with lows 100,101,102,103,104,105. The last
  // three lines are 103->104, 104->105, 105->106, so the break level is 103.
  const rising = [100, 101, 102, 103, 104, 105, 106];

  // A dip to 103.5 stays above the 3-line low: still an uptrend.
  const shallow = lineBreakLines(fromCloses([...rising, 103.5]), { lineCount: 3 });
  assert.equal(shallow.every((line) => line.direction === 1), true);

  // A dip under 103 breaks the 3-line low and flips the trend.
  const deep = lineBreakLines(fromCloses([...rising, 102.9]), { lineCount: 3 });
  assert.equal(deep.some((line) => line.direction === -1), true);
  assert.equal(deep[deep.length - 1].from, 106);
  assert.equal(deep[deep.length - 1].to, 102.9);
});

test("a wider line count needs a deeper break before flipping", () => {
  // Rising to 103 then dipping to 100.5. With 2 lines the break level is 101
  // (the low of 101->102), so it flips; with 4 lines the level is 100, so the
  // same dip paints nothing.
  const closes = [100, 101, 102, 103, 100.5];
  const two = lineBreakLines(fromCloses(closes), { lineCount: 2 });
  const four = lineBreakLines(fromCloses(closes), { lineCount: 4 });

  assert.equal(two.some((line) => line.direction === -1), true);
  assert.equal(four.every((line) => line.direction === 1), true);
  assert.ok(two.length > four.length, `two=${two.length} four=${four.length}`);
});

test("line break line index is 1-based on a zig-zag series", () => {
  const lines = lineBreakLines(fromCloses([100, 103, 99, 104, 98, 105]), { lineCount: 3 });
  lines.forEach((line, position) => assert.equal(line.index, position + 1));
  // The zig-zag must actually alternate, otherwise the index test is vacuous.
  assert.ok(lines.some((line) => line.direction === 1));
  assert.ok(lines.some((line) => line.direction === -1));
});

test("line break rejects a degenerate series", () => {
  assert.deepEqual(lineBreakLines([]), []);
  assert.deepEqual(lineBreakLines(fromCloses([100])), []);
});

test("line break segments map lines onto consecutive x slots", () => {
  const lines = lineBreakLines(fromCloses([100, 101, 102, 103, 104]), { lineCount: 3 });
  const segments = lineBreakSegments(lines);
  assert.equal(segments.length, lines.length);
  segments.forEach((segment, position) => {
    assert.equal(segment.x, position);
    assert.equal(segment.from, lines[position].from);
    assert.equal(segment.to, lines[position].to);
    assert.equal(segment.time, lines[position].sourceTime);
  });
});