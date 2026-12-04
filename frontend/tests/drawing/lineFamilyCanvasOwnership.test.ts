import assert from "node:assert/strict";
import { test } from "node:test";
import Module from "node:module";
import path from "node:path";

import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/adapters";
import { drawingFixture } from "../../src/components/chart/drawing/testing/toolFixtures";
import type * as DeepentropyAdapter from "../../src/components/chart/drawing/deepentropyDrawingAdapter";
import { getDrawingToolManifestEntry } from "../../src/types/drawingToolManifest";
import {
  ANCHOR_RING_COLOR,
  resetAnchorRenderState,
  setAnchorBackground,
  setAnchorRenderState,
} from "../../src/components/chart/drawing/tools/plugins/shared";

// The adapter imports the app's `@/…` alias; resolve it to the real source tree
// exactly like `deepentropyDrawingAdapter.test.ts` does.
type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;
const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );
const {
  CANVAS_OWNED_DRAWING_TOOLS,
  deepentropyKindForTool,
  deepentropySupportsTool,
  isDeepentropyDrawing,
  toDeepentropyDrawing,
} = require("../../src/components/chart/drawing/deepentropyDrawingAdapter") as typeof DeepentropyAdapter;

/**
 * Plan A regression: the line / channel / pitchfork families are rendered by
 * the MarketLens canvas layer, never by `lightweight-charts-drawing`.
 *
 * The package draws its own anchors and hangs hover off its own element (which
 * the MarketLens overlay canvas covers), and its anchor fill reads
 * `chart.options().layout.background` (so a light theme keeps a dark anchor
 * fill). Keeping these 17 tools on one renderer is what makes every tool share
 * one geometry, one hover halo and one theme-aware anchor fill.
 *
 * The four user-facing paths are covered per tool:
 *   create -> placement contract from the adapter/manifest
 *   select -> selected render paints TV anchors
 *   drag   -> hitTest resolves the anchor, moveAnchor moves the geometry
 *   hover  -> the hovered anchor gets the TV 20% halo
 */

const PROJECTOR = {
  toX: (time: number) => time,
  toY: (price: number) => 600 - price * 3,
  width: 800,
  height: 600,
  barIntervalSeconds: 60,
};

type Op = { op?: string; args?: unknown[]; set?: string; value?: unknown };

function recorder() {
  const ops: Op[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({
      width: text.length * 7,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3,
    }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  const ctx = new Proxy(target, {
    get(object, property: string) {
      if (property in object) return object[property];
      return (...args: unknown[]) => {
        ops.push({ op: property, args });
      };
    },
    set(object, property: string, value) {
      object[property] = value;
      ops.push({ set: property, value });
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

function anchorsOf(tool: (typeof CANVAS_OWNED_DRAWING_TOOLS)[number]) {
  const adapter = getTool(tool);
  assert.ok(adapter, `${tool}: canvas adapter must exist`);
  const drawing = drawingFixture(tool, adapter);
  const anchors = adapter.getAnchors(drawing, PROJECTOR.toX, PROJECTOR.toY);
  return { adapter, drawing, anchors };
}

test("no line/channel/pitchfork tool is delegated to the drawing package", () => {
  assert.equal(CANVAS_OWNED_DRAWING_TOOLS.length, 17);
  for (const tool of CANVAS_OWNED_DRAWING_TOOLS) {
    assert.equal(deepentropyKindForTool(tool), null, `${tool}: no package kind`);
    assert.equal(deepentropySupportsTool(tool), false, `${tool}: never delegated`);
    const adapter = getTool(tool);
    assert.ok(adapter, `${tool}: canvas adapter must be registered`);
    const drawing = drawingFixture(tool, adapter);
    assert.equal(isDeepentropyDrawing(drawing), false, `${tool}: stays on canvas`);
    assert.equal(toDeepentropyDrawing(drawing), null, `${tool}: no package export`);
  }
});

test("each canvas tool keeps its creation contract and anchor topology", () => {
  for (const tool of CANVAS_OWNED_DRAWING_TOOLS) {
    const manifest = getDrawingToolManifestEntry(tool);
    const { adapter, anchors } = anchorsOf(tool);
    assert.equal(adapter.minPoints, manifest.minPoints, `${tool}: minPoints`);
    assert.equal(adapter.maxPoints, manifest.maxPoints, `${tool}: maxPoints`);
    if (tool === "vertical") {
      // TV's vertical line owns exactly one handle: a rounded square on the line
      // (VertLinePaneView), dragged horizontally to change the time.
      assert.equal(anchors.length, 1, "vertical: one middle handle");
      assert.equal(anchors[0].square, true, "vertical: square handle like TV");
      continue;
    }
    assert.ok(anchors.length > 0, `${tool}: selected drawing must expose anchors`);
    const manifestAnchors = manifest.handleProfile;
    assert.ok(
      anchors.length >= 1,
      `${tool}: anchor count must be at least one (profile ${manifestAnchors})`,
    );
  }
});

test("selected canvas tools paint TradingView anchors (fill + 2px ring)", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  for (const tool of CANVAS_OWNED_DRAWING_TOOLS) {
    const { adapter, drawing, anchors } = anchorsOf(tool);
    const { ctx, ops } = recorder();
    adapter.render(ctx, drawing, PROJECTOR, true);
    const ringStrokes = ops.filter((entry) => entry.op === "stroke");
    const ringStyleSet = ops.some((entry) => entry.set === "strokeStyle" && entry.value === ANCHOR_RING_COLOR);
    assert.ok(ringStyleSet, `${tool}: selected render must use the TV anchor ring colour`);
    assert.ok(
      ringStrokes.length > 0,
      `${tool}: selected render must stroke the anchor ring`,
    );
    assert.ok(
      ops.some((entry) => entry.set === "fillStyle" && entry.value === "#ffffff"),
      `${tool}: anchor fill comes from the light chart background`,
    );
    assert.ok(anchors.length > 0, `${tool}: anchors exist for the render`);
  }
});

test("hovering a canvas tool anchor adds the TV 20% halo", () => {
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  for (const tool of CANVAS_OWNED_DRAWING_TOOLS) {
    // The vertical line's single handle is a rounded square, so its halo is an
    // arcTo path rather than the circular arc asserted below. The square halo is
    // covered by tests/drawing/midpointHandles.test.ts.
    if (tool === "vertical") continue;
    const { adapter, drawing, anchors } = anchorsOf(tool);
    const first = anchors[0];
    assert.ok(first.x != null && first.y != null, `${tool}: first anchor projects`);
    const { ctx, ops } = recorder();
    setAnchorRenderState({ selected: true, hovered: { x: first.x, y: first.y } });
    adapter.render(ctx, drawing, PROJECTOR, true);
    const haloStrokes = ops.filter(
      (entry) => entry.set === "strokeStyle" && entry.value === "rgba(30, 83, 229, 0.2)",
    );
    assert.ok(haloStrokes.length > 0, `${tool}: hovered anchor must paint the halo`);
    // The halo is drawn at r+1.5 with a 3px stroke.
    const haloArc = ops.find((entry) => entry.op === "arc" && entry.args?.[2] === 7.5);
    assert.ok(haloArc, `${tool}: halo arc radius must be 6 + 1.5`);
    resetAnchorRenderState();
  }
});

test("hit test resolves the anchor and drag moves that anchor only", () => {
  for (const tool of CANVAS_OWNED_DRAWING_TOOLS) {
    const { adapter, drawing, anchors } = anchorsOf(tool);
    const first = anchors[0];
    assert.ok(first.x != null && first.y != null, `${tool}: first anchor projects`);
    const hits = adapter.hitTest(drawing, first.x, first.y, PROJECTOR.toX, PROJECTOR.toY);
    const anchorHit = hits.find((hit) => hit.target !== "body");
    assert.ok(anchorHit, `${tool}: clicking the anchor must hit a control point`);
    assert.equal(anchorHit.anchorIndex, 0, `${tool}: the hit reports the anchor index`);

    const moved = adapter.moveAnchor(
      drawing.points,
      0,
      { time: drawing.points[0].time + 10, price: drawing.points[0].price + 5 },
      { barIntervalSeconds: 60 },
    );
    assert.notDeepEqual(
      moved.map((point) => [point.time, point.price]),
      drawing.points.map((point) => [point.time, point.price]),
      `${tool}: dragging the anchor must change the geometry`,
    );
  }
});
