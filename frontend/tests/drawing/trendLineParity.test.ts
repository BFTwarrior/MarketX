import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import type { Projector } from "../../src/components/chart/drawing/drawingRenderer";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/TrendLineTool";
import { SpatialIndex } from "../../src/components/chart/drawing/renderer/SpatialIndex";
import {
  extendSegment,
  extendSegmentForRender,
  fullViewportBounds,
} from "../../src/components/chart/drawing/tools/plugins/lineGeometry";
import { renderLineText, renderShapeText } from "../../src/components/chart/drawing/tools/plugins/shared";
import { resolveDrawingCreationDefaults } from "../../src/components/chart/drawing/settings/drawingToolPreferences";
import { applyDrawingTemplateStyle } from "../../src/components/chart/drawing/settings/drawingSettingsSchema";
import {
  buildDrawingSettingsCommit,
  buildDrawingSettingsRevert,
} from "../../src/components/chart/drawing/settings/drawingSettingsTransaction";

function trendline(extend?: Drawing["extend"]): Drawing {
  return {
    id: "trendline-extend",
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 2,
    points: [
      { time: 10, price: 10 },
      { time: 20, price: 20 },
    ],
    extend,
  };
}

const identity = (value: number) => value;

function recordingContext() {
  const texts: { text: string; x: number; y: number }[] = [];
  const translates: { x: number; y: number }[] = [];
  const rotates: number[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string, x: number, y: number) => texts.push({ text, x, y }),
    translate: (x: number, y: number) => translates.push({ x, y }),
    rotate: (angle: number) => rotates.push(angle),
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => {};
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, texts, translates, rotates };
}

/** Apply the canvas translate+rotate recorded by renderLineText to a local point. */
function toScreen(
  x: number,
  y: number,
  translate: { x: number; y: number },
  angle: number,
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: translate.x + x * cos - y * sin,
    y: translate.y + x * sin + y * cos,
  };
}

/** Signed perpendicular distance from point to the infinite line a→b. */
function perpendicularDistance(
  point: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  return ((point.x - a.x) * dy - (point.y - a.y) * dx) / length;
}

test("extendSegment grows past the requested anchor without moving the original span", () => {
  const segment = {
    a: { x: 10, y: 10 },
    b: { x: 20, y: 20 },
  };
  assert.deepEqual(extendSegment(segment, undefined), segment);
  assert.deepEqual(extendSegment(segment, "none"), segment);

  // Right keeps `a` and pushes `b` far along a→b.
  const right = extendSegment(segment, "right");
  assert.deepEqual(right.a, segment.a);
  assert.ok(right.b.x > 1000 && right.b.y > 1000);

  // Left keeps `b` and pushes `a` far the other way.
  const left = extendSegment(segment, "left");
  assert.deepEqual(left.b, segment.b);
  assert.ok(left.a.x < -1000 && left.a.y < -1000);

  // Both ends move away from the original anchors.
  const both = extendSegment(segment, "both");
  assert.ok(both.a.x < -1000 && both.b.x > 1000);
});

test("the render-only extension is bounded by the viewport", () => {
  const segment = { a: { x: 10, y: 10 }, b: { x: 20, y: 20 } };
  const proj: Projector = {
    width: 800,
    height: 600,
    toX: identity,
    toY: identity,
  };
  const rendered = extendSegmentForRender(segment, "right", proj);
  assert.deepEqual(rendered.a, segment.a);
  assert.ok(rendered.b.x > 800 && rendered.b.x < 100000);
});

test("hit testing follows the extended body at extreme viewport coordinates", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);

  // A point far beyond the second anchor and exactly on the line.
  const beyond = adapter.hitTest(trendline(), 200_000, 200_000, identity, identity);
  assert.equal(beyond.some((hit) => hit.target === "body"), false);

  const right = adapter.hitTest(trendline("right"), 200_000, 200_000, identity, identity);
  assert.equal(right.some((hit) => hit.target === "body"), true);

  // Left extends through the first anchor, so the same far point must miss.
  const left = adapter.hitTest(trendline("left"), 200_000, 200_000, identity, identity);
  assert.equal(left.some((hit) => hit.target === "body"), false);
  const leftBack = adapter.hitTest(trendline("left"), -200_000, -200_000, identity, identity);
  assert.equal(leftBack.some((hit) => hit.target === "body"), true);

  // Both is the full infinite line.
  const both = adapter.hitTest(trendline("both"), -200_000, -200_000, identity, identity);
  assert.equal(both.some((hit) => hit.target === "body"), true);

  // Anchors remain interactive at their original position.
  const anchor = adapter.hitTest(trendline("right"), 10, 10, identity, identity);
  assert.equal(anchor.some((hit) => hit.target === "p1"), true);
});

test("extended trend line bounds use the shared pane-sized convention", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);
  const plain = adapter.boundingBox(trendline(), identity, identity);
  assert.ok(plain);
  assert.ok(plain.w < 100);

  for (const extend of ["left", "right", "both"] as const) {
    const box = adapter.boundingBox(trendline(extend), identity, identity);
    assert.deepEqual(box, fullViewportBounds(), extend);
    assert.ok(box);
    assert.ok(Number.isFinite(box.x) && Number.isFinite(box.y));
    // The pane-sized box always covers a normal 800×600 viewport.
    assert.ok(box.x <= 0 && box.x + box.w >= 800);
    assert.ok(box.y <= 0 && box.y + box.h >= 600);
  }
});

test("SpatialIndex accepts the pane-sized bounds for extended trend lines", () => {
  const index = new SpatialIndex();
  const far = {
    ...trendline("right"),
    id: "far-extended-trendline",
    points: [
      { time: 10_000, price: 10_000 },
      { time: 10_100, price: 10_100 },
    ],
  };
  index.rebuild([far], identity, identity);
  const viewport = index.queryViewport(0, 0, 800, 600);
  assert.equal(viewport.some((drawing) => drawing.id === far.id), true);
});

test("line text alignment honours TV semantics on a 45-degree line", () => {
  const line = { a: { x: 0, y: 0 }, b: { x: 100, y: 100 } };
  const results = new Map<string, { y: number; screen: { x: number; y: number } }>();

  for (const vAlign of ["top", "middle", "bottom"] as const) {
    const { context, texts, translates, rotates } = recordingContext();
    renderLineText(
      context,
      { text: "Hello", fontSize: 10, color: "#fff", textHAlign: "center", textVAlign: vAlign },
      line.a.x,
      line.a.y,
      line.b.x,
      line.b.y,
      false,
    );
    assert.equal(rotates.length, 1);
    assert.ok(Math.abs(rotates[0] - Math.PI / 4) < 1e-9);
    assert.deepEqual(translates[0], { x: 50, y: 50 });
    results.set(vAlign, {
      y: texts[0].y,
      screen: toScreen(texts[0].x, texts[0].y, translates[0], rotates[0]),
    });
  }

  // top = text below the line, bottom = above it, middle = centred.
  assert.ok(results.get("top")!.y > 0);
  assert.equal(results.get("middle")!.y, 0);
  assert.ok(results.get("bottom")!.y < 0);
  assert.ok(results.get("top")!.screen.y > 50);
  assert.ok(Math.abs(results.get("middle")!.screen.y - 50) < 1e-9);
  assert.ok(results.get("bottom")!.screen.y < 50);

  // The perpendicular distance from the line equals the vertical offset.
  assert.ok(
    Math.abs(perpendicularDistance(results.get("top")!.screen, line.a, line.b) + results.get("top")!.y) < 1e-9,
  );
  assert.ok(
    Math.abs(perpendicularDistance(results.get("bottom")!.screen, line.a, line.b) + results.get("bottom")!.y) < 1e-9,
  );
});

test("line text alignment keeps its perpendicular offset on a vertical (90-degree) line", () => {
  const line = { a: { x: 100, y: 100 }, b: { x: 100, y: 300 } };
  const results = new Map<string, { y: number; screen: { x: number; y: number } }>();

  for (const vAlign of ["top", "middle", "bottom"] as const) {
    const { context, texts, translates, rotates } = recordingContext();
    renderLineText(
      context,
      { text: "V", fontSize: 10, color: "#fff", textHAlign: "center", textVAlign: vAlign },
      line.a.x,
      line.a.y,
      line.b.x,
      line.b.y,
      false,
    );
    assert.equal(rotates.length, 1);
    assert.ok(Math.abs(rotates[0] - Math.PI / 2) < 1e-9);
    assert.deepEqual(translates[0], { x: 100, y: 200 });
    results.set(vAlign, {
      y: texts[0].y,
      screen: toScreen(texts[0].x, texts[0].y, translates[0], rotates[0]),
    });
  }

  // A 90° rotation maps local +y (below the text) to screen -x.
  assert.ok(Math.abs(results.get("top")!.screen.x - (100 - results.get("top")!.y)) < 1e-9);
  assert.ok(Math.abs(results.get("top")!.screen.y - 200) < 1e-9);
  assert.ok(results.get("top")!.screen.x < 100);
  assert.ok(Math.abs(results.get("middle")!.screen.x - 100) < 1e-9);
  assert.ok(results.get("bottom")!.screen.x > 100);
});

test("horizontal alignment anchors the label on the line ends", () => {
  for (const hAlign of ["left", "center", "right"] as const) {
    const { context, texts, translates, rotates } = recordingContext();
    renderLineText(
      context,
      { text: "Ends", fontSize: 10, color: "#fff", textHAlign: hAlign, textVAlign: "middle" },
      0,
      0,
      100,
      100,
      false,
    );
    const expectedAnchor =
      hAlign === "left" ? { x: 0, y: 0 } : hAlign === "right" ? { x: 100, y: 100 } : { x: 50, y: 50 };
    assert.deepEqual(translates[0], expectedAnchor);
    assert.equal(context.textAlign, hAlign === "left" ? "left" : hAlign === "right" ? "right" : "center");
    assert.ok(Math.abs(rotates[0] - Math.PI / 4) < 1e-9);
    // The horizontal pad shifts the text away from the anchor, never behind it.
    if (hAlign === "left") assert.ok(texts[0].x > 0);
    if (hAlign === "right") assert.ok(texts[0].x < 0);
    if (hAlign === "center") assert.equal(texts[0].x, 0);
  }
});

test("legacy line labels keep the historic baseline", () => {
  const { context, texts } = recordingContext();
  renderLineText(
    context,
    { text: "One\nTwo", fontSize: 10, color: "#fff" },
    0,
    0,
    100,
    0,
    false,
  );
  assert.equal(context.textAlign, "center");
  // Old renderer: centred on a fixed -7px offset, +/- half a line for 2 lines.
  assert.ok(Math.abs(texts[0].y - (-7 - 6.1)) < 1e-9);
  assert.ok(Math.abs(texts[1].y - (-7 + 6.1)) < 1e-9);
});

test("textHAlign-only legacy line labels keep the -7px baseline", () => {
  const { context, texts, rotates } = recordingContext();
  renderLineText(
    context,
    { text: "Old", fontSize: 10, color: "#fff", textHAlign: "left" },
    0,
    0,
    100,
    0,
    false,
  );
  // textHAlign alone predates the new layout; it must not re-anchor the label.
  assert.equal(rotates[0], 0);
  assert.equal(context.textAlign, "center");
  assert.equal(texts[0].x, 0);
  assert.equal(texts[0].y, -7);
});

test("shape text alignment keeps its existing rendering", () => {
  const { context, texts } = recordingContext();
  renderShapeText(
    context,
    { text: "Shape", fontSize: 10, color: "#fff", textHAlign: "left" },
    0,
    0,
    100,
    50,
  );
  // Shape labels always honoured textHAlign; the line-only legacy guard does
  // not change the shape renderer.
  assert.equal(context.textAlign, "left");
  assert.equal(texts[0].x, 6);
});

test("new trend lines start from the captured TradingView defaults", () => {
  const defaults = resolveDrawingCreationDefaults("trendline", undefined, "#2962ff");
  assert.equal(defaults.lineWidth, 2);
  assert.equal(defaults.fontSize, 14);
  assert.equal(defaults.midpointRadius, 4);
  assert.equal(defaults.showMidpoint, true);
  assert.equal(defaults.lineStatsPosition, "right");
  assert.deepEqual(defaults.lineStats, []);
  assert.equal(defaults.lineStart, undefined);
  assert.equal(defaults.lineEnd, undefined);
  assert.equal(defaults.textVAlign, "top");
  assert.equal(defaults.textHAlign, "center");

  // Other tools are untouched.
  const rectangle = resolveDrawingCreationDefaults("rectangle", undefined, "#2962ff");
  assert.equal(rectangle.fontSize, undefined);
  assert.equal(rectangle.showMidpoint, undefined);
  assert.equal(rectangle.lineStatsPosition, undefined);
});

test("trend line templates carry the extend setting the geometry now honours", () => {
  const patch = applyDrawingTemplateStyle("trendline", {
    extend: "right",
    lineStart: "arrow",
    lineEnd: "arrow",
  });
  assert.equal(patch.extend, "right");
  // Start/End are no longer template fields; old stored templates cannot
  // reintroduce arrows onto new objects.
  assert.equal(patch.lineStart, undefined);
  assert.equal(patch.lineEnd, undefined);

  const { context, texts } = recordingContext();
  const adapter = getTool("trendline");
  assert.ok(adapter);
  adapter.render(
    context,
    { ...trendline("right"), text: "Extended" },
    { width: 800, height: 600, toX: identity, toY: identity },
    false,
  );
  assert.equal(texts.some((entry) => entry.text === "Extended"), true);
});

test("dialog rename is part of the single Ok transaction", () => {
  const before = trendline();
  const after = { ...before, name: "My Trend" };
  const change = buildDrawingSettingsCommit(after, before);
  assert.ok(change);
  // The name is committed together with everything else the dialog changed,
  // so the dialog's one PreviewedPropertyChangeCommand owns the undo entry.
  assert.deepEqual(change.after, { name: "My Trend" });
  assert.deepEqual(change.before, { name: undefined });

  const revert = buildDrawingSettingsRevert(after, before);
  assert.equal(revert.name, undefined);
});

