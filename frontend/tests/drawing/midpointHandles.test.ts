import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import type { DrawingTool } from "../../src/types/drawingToolManifest";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import { MIDDLE_ANCHOR_INDEX } from "../../src/components/chart/drawing/tools/plugins/lineGeometry";
import {
  resetAnchorRenderState,
  setAnchorBackground,
  setAnchorRenderState,
} from "../../src/components/chart/drawing/tools/plugins/shared";
import { hitTest } from "../../src/components/chart/drawing/hittest/HitTestEngine";
import { SelectionSession } from "../../src/components/chart/drawing/interaction/SelectionSession";
import { TransformSession } from "../../src/components/chart/drawing/interaction/TransformSession";
import "../../src/components/chart/drawing/tools/plugins/TrendLineTool";
import "../../src/components/chart/drawing/tools/plugins/RayTool";
import "../../src/components/chart/drawing/tools/plugins/ExtendedLineTool";
import "../../src/components/chart/drawing/tools/plugins/VerticalTool";
import "../../src/components/chart/drawing/tools/plugins/ChannelTool";
import "../../src/components/chart/drawing/tools/plugins/ChannelVariantsTool";
import "../../src/components/chart/drawing/tools/plugins/PitchforkTools";

/**
 * TradingView "Middle point" handles.
 *
 * Behaviour was reverse-engineered from the charting-library bundles vendored in
 * this repository (`the TradingView source/k-line-case-study-master/public/
 * charting_library/bundles`):
 *
 * - `LineSource.calcMiddlePoint(p1, p2)` = `((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)`,
 *   i.e. the screen midpoint of the two projected anchors.
 * - `TrendLinePaneView._updateImpl` appends that midpoint as a
 *   `SelectionRenderer` point with `hittestResult: HitTestResult.REGULAR`
 *   (real anchors use `CHANGEPOINT`, and only CHANGEPOINT starts a point edit),
 *   so dragging it translates the whole line — it does not spawn a parallel
 *   line or a parallel channel and nothing is re-selected.
 * - It is only visible while the drawing's "Middle point" option is on; every
 *   two-point line tool ships `showMiddlePoint: false` as its factory default.
 * - `VertLinePaneView` draws its single handle as a rounded square on the line
 *   with a horizontal-resize cursor, so dragging changes the time only.
 */

const projector = { toX: (n: number) => n, toY: (n: number) => n, width: 800, height: 600 };

function drawing(
  tool: DrawingTool,
  points: Drawing["points"],
  extra: Partial<Drawing> = {},
): Drawing {
  return {
    id: `midpoint-${tool}`,
    tool,
    color: "#2962FF",
    lineWidth: 2,
    points,
    ...extra,
  };
}

function recordingContext() {
  const calls: string[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({
      width: text.length * 7,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3,
    }),
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return (..._args: unknown[]) => calls.push(String(property));
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, calls };
}

// ---------------------------------------------------------------------------
// Trend line
// ---------------------------------------------------------------------------

test("trendline middle point is opt-in and sits on the screen midpoint", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const points = [{ time: 100, price: 100 }, { time: 300, price: 200 }];

  assert.deepEqual(
    adapter.getAnchors(drawing("trendline", points), projector.toX, projector.toY)
      .map((anchor) => anchor.index),
    [0, 1],
    "factory default (Middle point off) keeps the two anchors",
  );
  assert.deepEqual(
    adapter.getAnchors(
      drawing("trendline", points, { showMidpoint: false }),
      projector.toX,
      projector.toY,
    ).map((anchor) => anchor.index),
    [0, 1],
    "explicitly disabled keeps the two anchors",
  );

  const anchors = adapter.getAnchors(
    drawing("trendline", points, { showMidpoint: true }),
    projector.toX,
    projector.toY,
  );
  assert.deepEqual(anchors.map((anchor) => anchor.index), [0, 1, 2], "three handles when enabled");
  // TV computes the midpoint from the projected pixels, not from bar/plot data.
  assert.deepEqual(
    { x: anchors[2].x, y: anchors[2].y },
    { x: 200, y: 150 },
    "middle handle is the geometric midpoint of p1-p2",
  );
  assert.equal(anchors[2].square, undefined, "trend line handles stay round");
  assert.equal(anchors[2].drag, "move", "middle point is a move handle, not a resize handle");
  assert.equal(anchors[0].drag, undefined, "p1 still resizes");
});

test("two-point line midpoint is smaller than its endpoints by default", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const points = [{ time: 100, price: 100 }, { time: 300, price: 200 }];
  const collectRadii = (extra: Partial<Drawing>) => {
    const { context } = recordingContext();
    const radii: number[] = [];
    context.arc = (_x, _y, radius) => { radii.push(radius); };
    adapter.render(context, drawing("trendline", points, { showMidpoint: true, ...extra }), projector, true);
    return radii;
  };

  resetAnchorRenderState();
  // The first arc cuts the line stroke one pixel beyond the midpoint ring.
  assert.deepEqual(collectRadii({}), [5, 5.5, 5.5, 3.5]);
  assert.deepEqual(collectRadii({ endpointRadius: 5, midpointRadius: 3 }), [4, 4.5, 4.5, 2.5]);
  assert.deepEqual(collectRadii({ endpointRadius: 6, midpointRadius: 6 }), [5, 5.5, 5.5, 3.5]);
});

test("first press on either trendline endpoint starts a resize at the raw pixel", () => {
  const chart = drawing("trendline", [{ time: 100, price: 100 }, { time: 300, price: 100 }], {
    showMidpoint: true,
  });
  for (const [x, anchorIndex] of [[100, 0], [300, 1]]) {
    const hit = hitTest([chart], { time: 200, price: 100 }, projector.toX, projector.toY, {
      pointerType: "mouse",
      pointerPixels: { x, y: 100 },
    });
    assert.equal(hit?.anchorIndex, anchorIndex);
    const outcomes = new SelectionSession().pointerDown({
      hit, clientX: x, clientY: 100, timeStamp: 0, button: 0,
      toggleSelection: false, drawingsLocked: false,
      selectedDrawingIds: new Set(), drawings: [chart],
    });
    assert.ok(outcomes.some((outcome) => outcome.kind === "transform" &&
      outcome.mode === "resize" && outcome.anchorIndex === anchorIndex));
  }
  assert.equal(hitTest([chart], null, projector.toX, projector.toY, {
    pointerPixels: { x: 200, y: 100 },
  })?.target, "body");
});

test("trendline middle point follows the projection on a skewed price scale", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  // Non-identity projector: price 0 -> y 600, price 1 -> y 0.
  const toY = (price: number) => 600 - price * 600;
  const anchors = adapter.getAnchors(
    drawing("trendline", [{ time: 10, price: 0.2 }, { time: 30, price: 0.8 }], { showMidpoint: true }),
    (time: number) => time * 10,
    toY,
  );
  assert.deepEqual(
    { x: anchors[2].x, y: anchors[2].y },
    { x: 200, y: 300 },
    "midpoint uses projected p1/p2, matching TV calcMiddlePoint",
  );
});

test("trendline middle point hit keeps its own identity and asks for a move", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const chart = drawing(
    "trendline",
    [{ time: 100, price: 100 }, { time: 300, price: 200 }],
    { showMidpoint: true },
  );
  const hits = adapter.hitTest(chart, 200, 150, projector.toX, projector.toY);
  const middle = hits.find((hit) => hit.anchorIndex === 2);
  assert.ok(middle, "the middle handle answers a hit test at the midpoint");
  assert.equal(middle.target, "p3");
  assert.equal(middle.drag, "move");
  assert.equal(middle.distance, 0);

  // Regression: with the option off the midpoint is just line body.
  const offHits = adapter.hitTest(
    drawing("trendline", chart.points),
    200,
    150,
    projector.toX,
    projector.toY,
  );
  assert.deepEqual(
    offHits.map((hit) => hit.target),
    ["body"],
    "no middle handle when Middle point is off",
  );
});

test("short trendline: the handle under the pointer wins over its neighbours", () => {
  // 20 px apart: the midpoint is only 10 px away from each anchor, so all three
  // discs overlap within the 24 px handle radius.
  const chart = drawing(
    "trendline",
    [{ time: 100, price: 100 }, { time: 120, price: 100 }],
    { showMidpoint: true },
  );
  const selected = { selectedDrawingIds: new Set([chart.id]), pointerType: "mouse" };

  const atMiddle = hitTest(
    [chart],
    { time: 110, price: 100 },
    projector.toX,
    projector.toY,
    selected,
  );
  assert.ok(atMiddle);
  assert.equal(atMiddle.anchorIndex, 2, "grabbing the middle picks anchor 2, not an endpoint");
  assert.equal(atMiddle.drag, "move");

  const atFirst = hitTest(
    [chart],
    { time: 100, price: 100 },
    projector.toX,
    projector.toY,
    selected,
  );
  assert.ok(atFirst);
  assert.equal(atFirst.anchorIndex, 0, "grabbing p1 still resizes p1");
  assert.equal(atFirst.drag, undefined);
});

test("selection turns the middle point into a move drag and endpoints into resizes", () => {
  const chart = drawing(
    "trendline",
    [{ time: 100, price: 100 }, { time: 300, price: 200 }],
    { showMidpoint: true },
  );
  const session = new SelectionSession();
  const sample = (time: number, price: number) => ({
    hit: hitTest([chart], { time, price }, projector.toX, projector.toY, {
      selectedDrawingIds: new Set([chart.id]),
      pointerType: "mouse",
    }),
    clientX: 0,
    clientY: 0,
    timeStamp: 0,
    button: 0,
    toggleSelection: false,
    drawingsLocked: false,
    selectedDrawingIds: new Set([chart.id]),
    drawings: [chart],
  });

  const middleOutcome = session
    .pointerDown(sample(200, 150))
    .find((outcome) => outcome.kind === "transform");
  assert.ok(middleOutcome && middleOutcome.kind === "transform");
  assert.equal(middleOutcome.mode, "move");
  assert.equal(middleOutcome.anchorIndex, 2, "handle identity survives for the hover halo");

  const endOutcome = new SelectionSession()
    .pointerDown(sample(100, 100))
    .find((outcome) => outcome.kind === "transform");
  assert.ok(endOutcome && endOutcome.kind === "transform");
  assert.equal(endOutcome.mode, "resize");
  assert.equal(endOutcome.anchorIndex, 0);
});

test("dragging the middle point translates the line and keeps it parallel", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const points = [{ time: 100, price: 100 }, { time: 300, price: 200 }];
  const chart = drawing("trendline", points, { showMidpoint: true });

  // Same call the interaction layer makes for a `move` drag.
  const session = new TransformSession({
    drawing: chart,
    dragStart: { time: 200, price: 150 },
    anchorIndex: 2,
    mode: "move",
  });
  const moved = session.update({ time: 240, price: 120 }).get(chart.id);
  assert.ok(moved);
  assert.deepEqual(moved, [
    { time: 140, price: 70 },
    { time: 340, price: 170 },
  ]);
  // Parallel: identical direction vector, identical length.
  assert.deepEqual(
    { dt: moved[1].time - moved[0].time, dp: moved[1].price - moved[0].price },
    { dt: 200, dp: 100 },
    "the line keeps its slope and span",
  );
  assert.equal(moved.length, points.length, "no extra object is created");

  // The adapter-level middle-handle drag produces the same translation.
  assert.deepEqual(adapter.moveAnchor(points, 2, { time: 240, price: 120 }), moved);
  // Endpoint drags stay single-point edits.
  assert.deepEqual(adapter.moveAnchor(points, 0, { time: 40, price: 60 }), [
    { time: 40, price: 60 },
    { time: 300, price: 200 },
  ]);
});

test("ray and extended line expose the same opt-in middle handle", () => {
  const points = [{ time: 100, price: 100 }, { time: 300, price: 200 }];
  for (const tool of ["ray", "extendedLine"] as const) {
    const adapter = getTool(tool);
    assert.ok(adapter, `${tool} adapter`);
    assert.deepEqual(
      adapter.getAnchors(drawing(tool, points), projector.toX, projector.toY)
        .map((anchor) => anchor.index),
      [0, 1],
      `${tool}: factory default keeps two handles`,
    );
    const anchors = adapter.getAnchors(
      drawing(tool, points, { showMidpoint: true }),
      projector.toX,
      projector.toY,
    );
    assert.deepEqual(anchors.map((anchor) => anchor.index), [0, 1, 2], `${tool}: opt-in third handle`);
    const hit = adapter.hitTest(
      drawing(tool, points, { showMidpoint: true }),
      200,
      150,
      projector.toX,
      projector.toY,
    ).find((candidate) => candidate.anchorIndex === 2);
    assert.ok(hit, `${tool}: middle handle is hit-testable`);
    assert.equal(hit.drag, "move");
  }
});

test("channel, flat top/bottom and pitchfork handle counts are untouched", () => {
  const p3 = [
    { time: 100, price: 100 },
    { time: 300, price: 160 },
    { time: 200, price: 60 },
  ];
  const p4 = [...p3, { time: 320, price: 80 }];
  const indexes = (tool: DrawingTool, points: Drawing["points"]) =>
    getTool(tool)!.getAnchors(drawing(tool, points), projector.toX, projector.toY)
      .map((anchor) => anchor.index);

  assert.deepEqual(indexes("channel", p3), [0, 1, 2], "parallel channel: 3 handles");
  assert.deepEqual(indexes("flatTopBottom", p3), [0, 1, 2, 3], "flat top/bottom: 4 handles");
  assert.deepEqual(indexes("disjointChannel", p4), [0, 1, 2, 3], "disjoint channel: 4 handles");
  for (const fork of ["pitchfork", "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork"] as const) {
    assert.deepEqual(indexes(fork, p3), [0, 1, 2], `${fork}: 3 handles`);
  }
});

// ---------------------------------------------------------------------------
// Vertical line
// ---------------------------------------------------------------------------

test("vertical line exposes one square handle on the line", () => {
  const adapter = getTool("vertical");
  assert.ok(adapter);
  const chart = drawing("vertical", [{ time: 120, price: 260 }]);
  const anchors = adapter.getAnchors(chart, projector.toX, projector.toY);
  assert.equal(anchors.length, 1, "TV vertical line has exactly one handle");
  assert.deepEqual(
    { index: anchors[0].index, x: anchors[0].x, y: anchors[0].y, target: anchors[0].target },
    { index: 0, x: 120, y: 260, target: "p1" },
  );
  assert.equal(anchors[0].square, true, "TV paints it as a rounded square");
});

test("vertical line handle hit and time-only drag", () => {
  const adapter = getTool("vertical");
  assert.ok(adapter);
  const chart = drawing("vertical", [{ time: 120, price: 260 }]);

  const hit = adapter.hitTest(chart, 121, 259, projector.toX, projector.toY)
    .find((candidate) => candidate.target === "p1");
  assert.ok(hit, "the handle answers a hit test");
  assert.equal(hit.anchorIndex, 0);
  assert.equal(hit.drag, undefined, "still a resize (time) handle, not a move handle");

  // Dragging the handle only changes the time; the stored price is not touched.
  assert.deepEqual(adapter.moveAnchor(chart.points, 0, { time: 300, price: 999 }), [
    { time: 300, price: 260 },
  ]);
});

test("trendline hover halo appears on either endpoint but not on the midpoint", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const chart = drawing("trendline", [
    { time: 100, price: 200 },
    { time: 200, price: 260 },
  ], { showMidpoint: true });
  const anchors = adapter.getAnchors(chart, projector.toX, projector.toY);
  setAnchorBackground("#ffffff");
  resetAnchorRenderState();
  setAnchorRenderState({ selected: true });
  const idle = recordingContext();
  adapter.render(idle.context, chart, projector, true);
  const strokes = (calls: string[]) => calls.filter((call) => call === "stroke").length;
  try {
    assert.equal(anchors.length, 3);
    for (const { index, x, y } of anchors) {
      assert.ok(x != null && y != null);
      setAnchorRenderState({ hovered: { x, y }, phase: "hovered" });
      const hovered = recordingContext();
      adapter.render(hovered.context, chart, projector, true);
      assert.equal(strokes(hovered.calls), strokes(idle.calls) + (index === MIDDLE_ANCHOR_INDEX ? 0 : 1));
    }
  } finally {
    resetAnchorRenderState();
  }
});

test("vertical line handle sits at the pane middle like TradingView", () => {
  const adapter = getTool("vertical");
  assert.ok(adapter);
  const chart = drawing("vertical", [{ time: 120, price: 260 }]);

  // TV: `new Point(points[0].x, pane.height() / 2)` — pane-relative, NOT the
  // drawing's price projection (which drifts with every price-scale zoom).
  const withPane = adapter.getAnchors(chart, projector.toX, projector.toY, {
    height: 798,
  });
  assert.equal(withPane.length, 1);
  assert.deepEqual(
    { index: withPane[0].index, x: withPane[0].x, y: withPane[0].y, square: withPane[0].square },
    { index: 0, x: 120, y: 399, square: true },
  );

  // Without a pane viewport (pure fixtures / adapter contract audit) it falls
  // back to the projected anchor point so the contract stays finite.
  const withoutPane = adapter.getAnchors(chart, projector.toX, projector.toY);
  assert.deepEqual({ x: withoutPane[0].x, y: withoutPane[0].y }, { x: 120, y: 260 });

  // Hit testing uses the same pane-relative Y, so the drawn handle is grabbable
  // at 399 and NOT at the stale price projection.
  const paneMiddleHit = adapter
    .hitTest(chart, 120, 399, projector.toX, projector.toY, { height: 798 })
    .find((candidate) => candidate.target === "p1");
  assert.ok(paneMiddleHit, "pane-middle handle answers a hit");
  assert.equal(paneMiddleHit.anchorIndex, 0);
  const priceYHit = adapter
    .hitTest(chart, 120, 260, projector.toX, projector.toY, { height: 798 })
    .find((candidate) => candidate.target === "p1");
  assert.equal(priceYHit, undefined, "the old price-Y position is no longer a handle");
});

test("selected vertical line paints one square handle and no round one", () => {
  const adapter = getTool("vertical");
  assert.ok(adapter);
  // Isolate the handle from the time-axis label chip (also an arcTo rounded box).
  const chart = drawing("vertical", [{ time: 120, price: 260 }], {
    showTimeLabel: false,
    text: undefined,
  });
  const { context, calls } = recordingContext();
  // Pane box (798) inside the taller canvas (828): TV measures the pane.
  adapter.render(
    context,
    chart,
    { ...projector, height: 828, paneHeight: 798 },
    true,
  );
  // shared.squareHandle draws a rounded square path: 4 arcTo corners, no arcs.
  assert.equal(calls.filter((call) => call === "arcTo").length, 4, "square handle corners");
  assert.equal(calls.filter((call) => call === "arc").length, 0, "no round handle");
  // Two strokes: the vertical line body itself + the single anchor ring.
  assert.equal(calls.filter((call) => call === "stroke").length, 2, "one anchor ring");

  // The handle disappears when the drawing is not selected (TV: anchors follow
  // hover/selection, the plugin only paints selected ones).
  const idle = recordingContext();
  adapter.render(idle.context, chart, projector, false);
  assert.equal(idle.calls.filter((call) => call === "arcTo").length, 0, "no handle while idle");
});
