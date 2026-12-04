import assert from "node:assert/strict";
import test from "node:test";
import { projectReplaySelectionX } from "../../src/components/chart/replaySelectionProjection.js";

test("Replay selection projection maps shared UTC between real timeframe bars", () => {
  assert.equal(
    projectReplaySelectionX([0, 300, 600], [10, 40, 70], 180, { from: 0, to: 600 }, 100),
    28,
  );
});

test("Replay selection projection uses exact real candle coordinates", () => {
  assert.equal(
    projectReplaySelectionX([0, 300, 600], [10, 40, 70], 300, { from: 0, to: 600 }, 100),
    40,
  );
});

test("irregular missing-bar gaps use elapsed UTC distance for coordinate projection only", () => {
  const projectedX = projectReplaySelectionX(
    [0, 60, 300],
    [0, 10, 70],
    180,
    { from: 0, to: 300 },
    100,
  );
  assert.equal(projectedX, 40);
  // The projection result is a screen coordinate; no candle/bar is returned
  // or synthesized to fill the missing interval between 60 and 300 seconds.
  assert.equal(typeof projectedX, "number");
});

test("Replay selection projection refuses missing neighbors and out-of-view times", () => {
  assert.equal(projectReplaySelectionX([300, 600], [40, 70], 0, { from: 0, to: 600 }, 100), null);
  assert.equal(projectReplaySelectionX([0, 300], [10, 40], 600, { from: 0, to: 600 }, 100), null);
  assert.equal(projectReplaySelectionX([0, 300, 600], [10, null, 70], 180, { from: 0, to: 600 }, 100), null);
  assert.equal(projectReplaySelectionX([0, 300, 600], [10, 40, 70], 180, { from: 0, to: 120 }, 100), null);
});
