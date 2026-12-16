import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawing } from "../../src/types/drawing";
import {
  buildDrawingObjectTree,
  drawingObjectLabel,
  normalizeDrawingObjectName,
  moveLayer, treeLayers, wrapSelection, SERIES_NODE,
} from "../../src/components/chart/drawing/objectTree/drawingObjectTree";
import {
  findPreviousDataWindowCandle,
  formatDataWindowDate,
  formatDataWindowInstrumentTitle,
  formatObjectTreeChartTitle,
  selectDataWindowCandle,
} from "../../src/components/chart/drawing/objectTree/dataWindowModel";

function drawing(id: string, zIndex: number, group?: Drawing["group"]): Drawing {
  return {
    id,
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 1,
    points: [{ time: 1, price: 2 }, { time: 2, price: 3 }],
    zIndex,
    group,
  };
}

test("object tree groups flat drawings and orders highest layer first", () => {
  const group = { id: "group-1", name: "Analysis" };
  const tree = buildDrawingObjectTree([
    drawing("bottom", 1),
    drawing("member-a", 2, group),
    drawing("member-b", 4, group),
    drawing("top", 5),
  ]);
  assert.deepEqual(tree.map((node) => node.kind === "group" ? node.id : node.drawing.id), ["top", "group-1", "bottom"]);
  assert.equal(tree[1].kind, "group");
  if (tree[1].kind === "group") {
    assert.deepEqual(tree[1].drawings.map((item) => item.id), ["member-b", "member-a"]);
  }
});

test("object labels normalize custom names and fall back to manifest labels", () => {
  assert.equal(normalizeDrawingObjectName("  " + "x".repeat(140) + "  ")?.length, 120);
  assert.equal(drawingObjectLabel({ tool: "trendline", name: "  Breakout  " }), "Breakout");
  assert.equal(drawingObjectLabel({ tool: "trendline" }), "Trendline");
});

test("moving a group or sibling uses the marked gap, including last place", () => {
  const group = { id: "group-1", name: "Analysis" };
  const rows = [drawing("top", 5), drawing("a", 4, group), drawing("b", 2, group), drawing("bottom", 1)];
  const layers = () => treeLayers(buildDrawingObjectTree(rows));
  const move = (source: string, target: string, side: "before" | "after") =>
    [...moveLayer(layers(), source, { target, side })!.order.keys()];
  assert.deepEqual(move("group-1", "top", "before"), ["a", "b", "top", "bottom"]);
  assert.deepEqual(move("top", "group-1", "after"), ["a", "b", "top", "bottom"]);
  assert.deepEqual(move("top", "bottom", "after"), ["a", "b", "bottom", "top"]);
  assert.deepEqual(move("a", "b", "after"), ["top", "b", "a", "bottom"]);
  assert.deepEqual(move("bottom", "top", "before"), ["bottom", "top", "a", "b"]);
  assert.equal(moveLayer(layers(), "group-1", { target: "a", side: "after" }), undefined);
  assert.equal(moveLayer(layers(), SERIES_NODE, { target: "a", side: "before" }), undefined);
});

test("nested empty folders round trip, accept drops and cannot contain an ancestor", () => {
  const layers = treeLayers(buildDrawingObjectTree([drawing("a", 1)]));
  const inner = wrapSelection(layers, new Set(["a"]))!;
  const outer = wrapSelection(layers, new Set(), inner.id)!;
  const out = moveLayer(layers, "a", { target: outer.id, side: "before" })!;
  assert.equal(out.order.get("a")?.group, undefined);
  assert.equal(out.folders.length, 2);
  const reload = () => treeLayers(buildDrawingObjectTree([{ ...drawing("a", 1), ...out.order.get("a") }], out.folders));
  assert.equal(moveLayer(reload(), outer.id, { target: inner.id, side: "inside" }), undefined);
  const back = moveLayer(reload(), "a", { target: inner.id, side: "inside" })!;
  assert.equal(back.order.get("a")?.group?.name, "Group 1");
  assert.equal(back.folders.find(f => f.id === inner.id)?.parent, outer.id);
});

test("chart and data window titles include ticker, venue, and timeframe in their measured order", () => {
  assert.equal(
    formatObjectTreeChartTitle("BINANCE:BTCUSDT", "1天", "Binance Spot"),
    "BTCUSDT · Binance, 1天",
  );
  assert.equal(
    formatDataWindowInstrumentTitle("BINANCE:BTCUSDT", "1天", "Binance Spot"),
    "BTCUSDT · 1天 · Binance",
  );
});

test("data window dates show a localized weekday and ISO date in the chart timezone", () => {
  const saturday = Date.UTC(2026, 11, 12) / 1000;
  assert.equal(formatDataWindowDate(saturday, "UTC", "zh-CN"), "周六 2026-12-12");
  assert.equal(formatDataWindowDate(Number.NaN, "UTC", "zh-CN"), "—");
});

test("data window follows the crosshair candle and resolves its real previous candle", () => {
  const candles = [
    { time: 10, open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { time: 20, open: 11, high: 13, low: 10, close: 12, volume: 200 },
    { time: 30, open: 12, high: 14, low: 11, close: 13, volume: 300 },
  ];
  const hovered = candles[1];

  assert.equal(selectDataWindowCandle(hovered, candles), hovered);
  assert.equal(selectDataWindowCandle(null, candles), candles[2]);
  assert.equal(selectDataWindowCandle(null, candles, hovered.time), hovered);
  assert.equal(selectDataWindowCandle(null, candles, 99), null);
  assert.equal(findPreviousDataWindowCandle(candles, { ...hovered, time: 99 }), null);
  assert.equal(findPreviousDataWindowCandle(candles, hovered), candles[0]);
  assert.equal(findPreviousDataWindowCandle(candles, null), null);
});
