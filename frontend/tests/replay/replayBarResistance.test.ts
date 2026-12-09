import assert from "node:assert/strict";
import test from "node:test";

import {
  REPLAY_BAR_SWITCH_RESISTANCE_MIN_PX,
  REPLAY_BAR_SWITCH_RESISTANCE_RATIO,
  resistedReplayBarIndex,
} from "../../src/components/chart/replayBarResistance";

test("Replay bar switching holds the current bar inside the resistance margin", () => {
  // 20px bars: the midpoint sits 10px away, the margin adds 3px (15% of 20).
  const threshold = 10 + 20 * REPLAY_BAR_SWITCH_RESISTANCE_RATIO;
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 11,
      currentX: 0,
      neighbourX: 20,
      targetIndex: 4,
      currentIndex: 3,
    }),
    3,
    "just past the midpoint must not move the line",
  );
  assert.equal(
    resistedReplayBarIndex({
      pointerX: threshold,
      currentX: 0,
      neighbourX: 20,
      targetIndex: 4,
      currentIndex: 3,
    }),
    4,
    "clearing the margin switches to the neighbour",
  );
});

test("a decisive sideways move still jumps straight to the nearest bar", () => {
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 260,
      currentX: 0,
      neighbourX: 20,
      targetIndex: 16,
      currentIndex: 3,
    }),
    16,
  );
});

test("dense bars keep a minimum pixel resistance", () => {
  // 4px bars: 15% is 0.6px, so the 2px floor applies and the threshold is 4px.
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 3,
      currentX: 0,
      neighbourX: 4,
      targetIndex: 8,
      currentIndex: 7,
    }),
    7,
    "sub-pixel jitter must not advance the line",
  );
  assert.ok(REPLAY_BAR_SWITCH_RESISTANCE_MIN_PX > 4 * REPLAY_BAR_SWITCH_RESISTANCE_RATIO);
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 4,
      currentX: 0,
      neighbourX: 4,
      targetIndex: 8,
      currentIndex: 7,
    }),
    8,
  );
});

test("missing or degenerate projections fall back to the nearest bar", () => {
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 5,
      currentX: 0,
      neighbourX: null,
      targetIndex: 2,
      currentIndex: 1,
    }),
    2,
  );
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 5,
      currentX: 0,
      neighbourX: 0,
      targetIndex: 2,
      currentIndex: 1,
    }),
    2,
  );
  assert.equal(
    resistedReplayBarIndex({
      pointerX: 1,
      currentX: 0,
      neighbourX: 20,
      targetIndex: 1,
      currentIndex: 1,
    }),
    1,
  );
});
