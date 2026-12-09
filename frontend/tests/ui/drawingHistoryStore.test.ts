import assert from "node:assert/strict";
import test from "node:test";
import { drawingCommandManager } from "../../src/components/chart/drawing/history/CommandManager";

/**
 * The undo/redo toolbar buttons derive their disabled state from
 * `drawingCommandManager.canUndo` / `canRedo` through `subscribe`. Canvas
 * hit-testing cannot be driven reliably from a headless run, so this pins the
 * store contract the buttons depend on: the flags the buttons read must flip
 * exactly at the moments a user would expect.
 */

function makeCommand(label: string) {
  let applied = false;
  return {
    label,
    execute: () => {
      applied = true;
    },
    undo: () => {
      applied = false;
    },
    redo: () => {
      applied = true;
    },
    isApplied: () => applied,
  };
}

test("undo/redo availability flips as history is built and consumed", () => {
  drawingCommandManager.clear();
  assert.equal(drawingCommandManager.canUndo, false, "empty history cannot undo");
  assert.equal(drawingCommandManager.canRedo, false, "empty history cannot redo");

  const cmd = makeCommand("create");
  drawingCommandManager.execute(cmd as never);
  assert.equal(cmd.isApplied(), true, "execute applies the command");
  assert.equal(drawingCommandManager.canUndo, true, "undo becomes available");

  drawingCommandManager.undo();
  assert.equal(cmd.isApplied(), false, "undo reverts the command");
  assert.equal(drawingCommandManager.canUndo, false, "nothing left to undo");
  assert.equal(drawingCommandManager.canRedo, true, "redo becomes available");

  drawingCommandManager.redo();
  assert.equal(cmd.isApplied(), true, "redo reapplies the command");
  assert.equal(drawingCommandManager.canRedo, false, "nothing left to redo");
  assert.equal(drawingCommandManager.canUndo, true, "undo available again");

  drawingCommandManager.clear();
});

test("subscribers fire so the buttons can re-render without polling", () => {
  drawingCommandManager.clear();
  let notifications = 0;
  const unsubscribe = drawingCommandManager.subscribe(() => {
    notifications += 1;
  });

  drawingCommandManager.execute(makeCommand("create") as never);
  assert.ok(notifications >= 1, "execute must notify subscribers");

  const afterExecute = notifications;
  drawingCommandManager.undo();
  assert.ok(
    notifications > afterExecute,
    "undo must notify subscribers so the disabled state updates",
  );

  unsubscribe();
  drawingCommandManager.clear();
});
