import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import {
  sceneOf,
  type Drawing as LibraryDrawing,
  type SceneItem,
} from "lightweight-charts-drawing";
import type * as DeepentropyAdapter from "../../src/components/chart/drawing/deepentropyDrawingAdapter";
import type { Drawing } from "../../src/types";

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
  deepentropyKindForTool,
  deepentropySupportsTool,
  fromDeepentropyDrawing,
  isDeepentropyDrawing,
  toDeepentropyDrawing,
} = require("../../src/components/chart/drawing/deepentropyDrawingAdapter") as typeof DeepentropyAdapter;

function drawing(overrides: Partial<Drawing> = {}): Drawing {
  return {
    id: "drawing-1",
    tool: "arrow",
    color: "#123456",
    lineWidth: 2,
    points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_000_900, price: 120 },
    ],
    visible: true,
    locked: false,
    ...overrides,
  } as Drawing;
}

test("maps supported MarketLens tools to the candidate drawing kinds", () => {
  // Line / channel / pitchfork tools are canvas-owned (plan A): no package kind.
  assert.equal(deepentropyKindForTool("trendline"), null);
  assert.equal(deepentropyKindForTool("channel"), null);
  assert.equal(deepentropyKindForTool("arrow"), "arrow");
  assert.equal(deepentropyKindForTool("fibRetracement"), "fib-retracement");
  assert.equal(deepentropyKindForTool("xabcdPattern"), "xabcd-pattern");
  assert.equal(deepentropyKindForTool("anchoredVWAP"), null);
  assert.equal(deepentropyKindForTool("long"), null);
});

test("delegates only tools whose placement and annotation contracts are compatible", () => {
  assert.equal(deepentropySupportsTool("trendline"), false);
  assert.equal(deepentropySupportsTool("channel"), false);
  assert.equal(deepentropySupportsTool("arrow"), true);
  assert.equal(deepentropySupportsTool("brush"), true);
  assert.equal(deepentropySupportsTool("disjointChannel"), false);
  assert.equal(deepentropySupportsTool("text"), false);
  assert.equal(deepentropySupportsTool("anchoredVWAP"), false);
});

test("routes only drawings whose geometry the candidate kind can represent", () => {
  assert.equal(isDeepentropyDrawing(drawing()), true);
  // A package kind with a different fixed point count keeps the drawing on the
  // MarketLens canvas renderer.
  assert.equal(isDeepentropyDrawing(drawing({
    tool: "arrow",
    points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_000_900, price: 120 },
      { time: 1_700_001_800, price: 90 },
    ],
  })), false);
  assert.equal(isDeepentropyDrawing(drawing({ points: [{ time: 1_700_000_000, price: 100 }] })), false);
  // Canvas-owned line/channel/pitchfork tools never route to the package, even
  // with a geometrically valid point list.
  assert.equal(
    isDeepentropyDrawing(drawing({ tool: "channel", points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_000_900, price: 120 },
    ] })),
    false,
  );
  assert.equal(isDeepentropyDrawing(drawing({ intervalVisibility: { timeframes: ["5m"] } })), false);
});

test("package-created fib retracement uses the canonical manifest tool", () => {
  const created = fromDeepentropyDrawing({
    id: "fib-package-1",
    kind: "fib-retracement",
    points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_000_900, price: 120 },
    ],
    style: { color: "#2962ff", width: 1.5 },
    locked: false,
    hidden: false,
  });
  assert.equal(created.tool, "fibRetracement");
});

test("converts chart coordinates and TradingView-style visual settings", () => {
  const source = drawing({
    fillColor: "#abcdef",
    opacity: 0.25,
    textColor: "#ffffff",
    text: "support",
    lineEnd: "arrow",
    extend: "right",
  });
  const converted = toDeepentropyDrawing(source);
  assert.ok(converted);
  assert.equal(converted.id, source.id);
  assert.equal(converted.kind, "arrow");
  assert.deepEqual(converted.points, source.points);
  assert.equal(converted.style.color, "#123456");
  assert.equal(converted.style.width, 2);
  assert.equal(converted.style.backgroundColor, "#abcdef");
  assert.equal(converted.style.transparency, 75);
  assert.equal(converted.style.text, "support");
  assert.equal(converted.style.rightEnd, 1);
  assert.equal(converted.style.extendRight, true);
  assert.equal(converted.locked, false);
  assert.equal(converted.hidden, false);
});

test("round-trips candidate edits without dropping MarketLens-only metadata", () => {
  const source = drawing({
    name: "Keep my label",
    zIndex: 17,
    serverRevision: 6,
    sync: { mode: "chart-only", symbol: "BINANCE:BTCUSDT", layoutId: "layout-a", chartId: "chart-a" },
  });
  const converted = toDeepentropyDrawing(source);
  assert.ok(converted);
  const updated = fromDeepentropyDrawing({
    ...converted,
    points: [converted.points[0], { ...converted.points[1], price: 130 }],
    style: { ...converted.style, color: "#ff0000", width: 3 },
  }, source);
  assert.equal(updated.id, source.id);
  assert.equal(updated.tool, "arrow");
  assert.equal(updated.points[1].price, 130);
  assert.equal(updated.color, "#ff0000");
  assert.equal(updated.lineWidth, 3);
  assert.equal(updated.name, "Keep my label");
  assert.equal(updated.zIndex, 17);
  assert.equal(updated.serverRevision, 6);
  assert.deepEqual(updated.sync, source.sync);
});

test("creates new MarketLens drawings from candidate placements", () => {
  const created = fromDeepentropyDrawing({
    id: "candidate-1",
    kind: "rectangle",
    points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_000_900, price: 120 },
    ],
    style: { color: "#00aa88", width: 2, lineStyle: "dashed", backgroundColor: "#00aa88", transparency: 60 },
    locked: false,
    hidden: false,
  });
  assert.equal(created.id, "candidate-1");
  assert.equal(created.tool, "rectangle");
  assert.equal(created.color, "#00aa88");
  assert.equal(created.lineWidth, 2);
  assert.equal(created.lineStyle, "dashed");
  assert.equal(created.opacity, 0.4);
  assert.equal(created.visible, true);
});

/** Convert with the real adapter, then ask the package for its render scene. */
function packageText(source: Drawing) {
  const converted = toDeepentropyDrawing(source);
  assert.ok(converted);
  const scene = sceneOf(
    converted as unknown as LibraryDrawing,
    [{ x: 100, y: 100 }, { x: 300, y: 200 }],
    { w: 800, h: 600, coords: null, selected: false },
  );
  const group = scene.find(
    (item): item is Extract<SceneItem, { t: "group" }> =>
      item.t === "group" &&
      typeof item.transform === "string" &&
      item.transform.startsWith("rotate("),
  );
  assert.ok(group);
  const text = group.items.find(
    (item): item is Extract<SceneItem, { t: "text" }> => item.t === "text",
  );
  assert.ok(text);
  const transform = group.transform;
  assert.ok(transform);
  const match = /^rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)$/.exec(transform);
  assert.ok(match, transform);
  const angle = (Number(match[1]) * Math.PI) / 180;
  const anchor = { x: Number(match[2]), y: Number(match[3]) };
  return {
    text,
    angle,
    anchor,
    final: {
      x: anchor.x + (text.x - anchor.x) * Math.cos(angle) - (text.y - anchor.y) * Math.sin(angle),
      y: anchor.y + (text.x - anchor.x) * Math.sin(angle) + (text.y - anchor.y) * Math.cos(angle),
    },
  };
}

test("maps TV label alignment and font styling into the package style", () => {
  const source = drawing({
    text: "label",
    fontSize: 14,
    textHAlign: "center",
    textVAlign: "top",
  });
  assert.equal(isDeepentropyDrawing(source), true);
  const converted = toDeepentropyDrawing(source);
  assert.ok(converted);
  assert.equal(converted.style.fontSize, 14);
  assert.equal(converted.style.horzLabelsAlign, "center");
  assert.equal(converted.style.vertLabelsAlign, "top");

  // Bold/italic still use the legacy renderer (package support exists, but
  // switching existing drawings between renderers is outside this repair).
  assert.equal(isDeepentropyDrawing({ ...source, bold: true }), false);
  assert.equal(isDeepentropyDrawing({ ...source, italic: true }), false);
});

test("round-trips label alignment edits from the package", () => {
  const source = drawing({
    text: "label",
    fontSize: 14,
    textHAlign: "center",
    textVAlign: "top",
  });
  const converted = toDeepentropyDrawing(source);
  assert.ok(converted);
  const updated = fromDeepentropyDrawing({
    ...converted,
    style: {
      ...converted.style,
      horzLabelsAlign: "left",
      vertLabelsAlign: "bottom",
      fontSize: 18,
    },
  }, source);
  assert.equal(updated.textHAlign, "left");
  assert.equal(updated.textVAlign, "bottom");
  assert.equal(updated.fontSize, 18);
});

test("package round-trip keeps legacy drawings free of default text fields", () => {
  const legacy = drawing({ text: "legacy label" });
  const converted = toDeepentropyDrawing(legacy);
  assert.ok(converted);
  const roundTrip = fromDeepentropyDrawing(converted, legacy);
  // Keys must be absent, not merely undefined: an explicit value would make
  // the legacy renderer treat the object as newly styled.
  assert.equal("fontSize" in roundTrip, false);
  assert.equal("textHAlign" in roundTrip, false);
  assert.equal("textVAlign" in roundTrip, false);

  // A package-created object with only factory defaults also stays empty.
  const created = fromDeepentropyDrawing(converted);
  assert.equal("fontSize" in created, false);
  assert.equal("textHAlign" in created, false);
  assert.equal("textVAlign" in created, false);
});

test("package edits that differ from the factory defaults are written back", () => {
  const legacy = drawing({ text: "legacy label" });
  const converted = toDeepentropyDrawing(legacy);
  assert.ok(converted);
  const updated = fromDeepentropyDrawing({
    ...converted,
    style: {
      ...converted.style,
      fontSize: 18,
      horzLabelsAlign: "right",
      vertLabelsAlign: "top",
    },
  }, legacy);
  assert.equal(updated.fontSize, 18);
  assert.equal(updated.textHAlign, "right");
  assert.equal(updated.textVAlign, "top");
});

test("package scene renders the default top, then bottom and left", () => {
  const top = packageText(drawing({
    text: "label",
    fontSize: 14,
    textHAlign: "center",
    textVAlign: "top",
  }));
  assert.ok(Math.abs(top.angle - Math.atan2(100, 200)) < 1e-9);
  assert.equal(top.text.anchor, "middle");
  // TV "top" aligns the box top edge to the line, so the text sits below it.
  assert.ok(top.text.y > top.anchor.y);
  assert.ok(top.final.y > top.anchor.y);

  const bottom = packageText(drawing({
    text: "label",
    fontSize: 14,
    textHAlign: "center",
    textVAlign: "bottom",
  }));
  assert.ok(bottom.text.y < bottom.anchor.y);
  assert.ok(bottom.final.y < bottom.anchor.y);

  const left = packageText(drawing({
    text: "label",
    fontSize: 14,
    textHAlign: "left",
    textVAlign: "top",
  }));
  assert.equal(left.anchor.x, 100);
  assert.equal(left.text.anchor, "start");
  assert.ok(left.text.x > left.anchor.x);
  assert.ok(left.final.x > left.anchor.x);
});

