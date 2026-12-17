import assert from "node:assert/strict";
import { test } from "node:test";
import { createRenderLoop } from "../../src/components/chart/drawing/renderer/CanvasRenderer";

test("drawing callbacks work through React refs and detached cleanup", (t) => {
  let requested = 0;
  const cancelled: number[] = [];
  let disposed = false;
  const frame = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame");
  const cancel = Object.getOwnPropertyDescriptor(globalThis, "cancelAnimationFrame");
  t.after(() => {
    if (frame) Object.defineProperty(globalThis, "requestAnimationFrame", frame);
    else Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    if (cancel) Object.defineProperty(globalThis, "cancelAnimationFrame", cancel);
    else Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
  });
  globalThis.requestAnimationFrame = () => ++requested;
  globalThis.cancelAnimationFrame = (id) => { cancelled.push(id); };
  const { markDirty, renderNow, destroy } = createRenderLoop({
    canvasRef: { current: null },
    toX: () => null,
    toY: () => null,
    getData: () => ({
      drawings: [], drawingsHidden: false, selectedDrawingId: null,
      drawColor: "#000", activeTool: "rectangle", machine: null,
      chartReady: false, livePoints: null, draggingId: null, hoveredId: null,
    }),
    onVersionChange: () => () => { disposed = true; },
  });
  const redrawRef = { current: markDirty };
  redrawRef.current();
  assert.equal(requested, 1);
  renderNow();
  markDirty(true, true);
  assert.equal(requested, 2);
  destroy();
  assert.deepEqual(cancelled, [1, 2]);
  assert.equal(disposed, true);
});
