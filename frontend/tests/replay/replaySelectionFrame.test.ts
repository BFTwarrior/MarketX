import assert from "node:assert/strict";
import test from "node:test";
import { createReplaySelectionFrame } from "../../src/components/chart/replaySelectionFrame";

test("pending replay frames paint the current selection, never an inactive closure", () => {
  let flush!: () => void;
  const paints: string[] = [];
  let requested = 0;
  const frames = createReplaySelectionFrame((callback) => { flush = callback; return ++requested; }, () => {});
  frames.setRenderer(() => paints.push("inactive"));
  frames.schedule();
  frames.setRenderer(() => paints.push("selected"));
  frames.schedule();
  assert.equal(requested, 1);
  flush();
  assert.deepEqual(paints, ["selected"]);
  frames.setRenderer(() => paints.push("moved"));
  frames.schedule();
  flush();
  assert.deepEqual(paints, ["selected", "moved"]);
});

test("canceling a replay frame allows a fresh frame after remount", () => {
  const canceled: number[] = [];
  let requested = 0;
  const frames = createReplaySelectionFrame(() => ++requested, (id) => canceled.push(id));
  frames.schedule();
  frames.cancel();
  frames.schedule();
  assert.deepEqual(canceled, [1]);
  assert.equal(requested, 2);
});
