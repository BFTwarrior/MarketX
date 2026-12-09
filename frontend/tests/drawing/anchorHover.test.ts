import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ANCHOR_RADIUS,
  ANCHOR_RING_COLOR,
  handle,
  paintAnchor,
  paintAnchorHalo,
  resetAnchorRenderState,
  setAnchorBackground,
  setAnchorRenderState,
  squareHandle,
} from "../../src/components/chart/drawing/tools/plugins/shared";

/**
 * Every drawing tool paints its control points through this shared renderer
 * (see the `handle()` / `squareHandle()` call-site list in
 * the drawing-control-point-hover evidence note). These tests lock the TradingView
 * anchor contract that the package-rendered trend line already uses:
 * radius 6, ring #1e53e5 (stroke 1, or 2 while selected), background fill, and
 * a 3px 20% halo on the hovered anchor only.
 */

type Op = { op?: string; args?: unknown[]; set?: string; value?: unknown };

function recorder() {
  const ops: Op[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop === "canvas") return { width: 800, height: 600 };
      if (prop === "measureText") return (text: string) => ({ width: text.length * 7 });
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        ops.push({ op: prop, args });
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      ops.push({ set: prop, value });
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const opsAfter = (marker: number) => ops.slice(marker);
  return { ctx, ops, opsAfter };
}

function arcs(ops: Op[]) {
  return ops.filter((entry) => entry.op === "arc");
}

function strokes(ops: Op[]) {
  return ops.filter((entry) => entry.op === "stroke");
}

function styleAt(ops: Op[], opIndex: number, prop: string) {
  for (let index = opIndex - 1; index >= 0; index -= 1) {
    const entry = ops[index];
    if (entry.set === prop) return entry.value;
  }
  return undefined;
}

test("default anchors are plain: radius 6, 1px TV-blue ring, background fill, no halo", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  const { ctx, ops } = recorder();
  handle(ctx, 100, 120, "#2962FF");
  const arcOps = arcs(ops);
  assert.equal(arcOps.length, 1, "only the anchor body arc, no hover halo");
  const radius = arcOps[0].args?.[2] as number;
  assert.equal(radius, ANCHOR_RADIUS - 0.5, "TV anchor radius 6 with a 1px ring");
  const stroke = strokes(ops)[0];
  const strokeIndex = ops.indexOf(stroke);
  assert.equal(styleAt(ops, strokeIndex, "strokeStyle"), ANCHOR_RING_COLOR);
  assert.equal(styleAt(ops, strokeIndex, "lineWidth"), 1);
  assert.equal(styleAt(ops, strokeIndex, "fillStyle"), "#ffffff");
});

test("selected anchors use a 2px ring, still with no halo", () => {
  setAnchorBackground("#131722");
  resetAnchorRenderState();
  setAnchorRenderState({ selected: true });
  const { ctx, ops } = recorder();
  handle(ctx, 10, 10, "#2962FF");
  assert.equal(arcs(ops).length, 1);
  assert.equal(arcs(ops)[0].args?.[2], ANCHOR_RADIUS - 1);
  const strokeIndex = ops.indexOf(strokes(ops)[0]);
  assert.equal(styleAt(ops, strokeIndex, "lineWidth"), 2);
  assert.equal(styleAt(ops, strokeIndex, "fillStyle"), "#131722");
});

test("the hovered anchor gets the 3px 20% halo just outside the ring", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  setAnchorRenderState({ hovered: { x: 50, y: 60 } });
  const { ctx, ops } = recorder();
  handle(ctx, 50, 60, "#2962FF");
  const arcOps = arcs(ops);
  assert.deepEqual(
    arcOps.map((entry) => entry.args?.[2]),
    [ANCHOR_RADIUS + 1.5, ANCHOR_RADIUS - 0.5],
    "halo at r+1.5 is painted before the anchor body",
  );
  const haloStrokeIndex = ops.indexOf(strokes(ops)[0]);
  assert.equal(styleAt(ops, haloStrokeIndex, "lineWidth"), 3);
  assert.equal(
    styleAt(ops, haloStrokeIndex, "strokeStyle"),
    "rgba(30, 83, 229, 0.2)",
    "TV 20% halo of color-tv-blue-600",
  );
});

test("only the hovered anchor carries the halo", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  setAnchorRenderState({ selected: true, hovered: { x: 50, y: 60 } });
  const { ctx, ops } = recorder();
  paintAnchor(ctx, 50, 60);
  const bodyOnly = recorder();
  paintAnchor(bodyOnly.ctx, 200, 60);
  assert.equal(arcs(ops).length, 2, "hovered anchor: halo + body");
  assert.equal(arcs(bodyOnly.ops).length, 1, "other anchors: body only");
});

test("paintAnchorHalo draws only the halo ring", () => {
  const { ctx, ops } = recorder();
  paintAnchorHalo(ctx, 80, 90);
  assert.equal(arcs(ops).length, 1);
  assert.equal(arcs(ops)[0].args?.[2], ANCHOR_RADIUS + 1.5);
  assert.equal(strokes(ops).length, 1);
  assert.equal(ops.some((entry) => entry.op === "fill"), false);
});

test("box anchors are rounded 12x12 squares with the same ring and halo", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  setAnchorRenderState({ hovered: { x: 5, y: 5 } });
  const { ctx, ops } = recorder();
  squareHandle(ctx, 5, 5, "#2962FF");
  assert.equal(arcs(ops).length, 0, "squares never use arc()");
  assert.equal(
    ops.filter((entry) => entry.op === "arcTo").length,
    8,
    "halo square + body square each use four rounded corners",
  );
});

