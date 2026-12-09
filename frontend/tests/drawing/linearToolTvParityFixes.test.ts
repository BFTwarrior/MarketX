import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CHANNEL_LEVELS, type ChannelLevelConfig, type Drawing } from "../../src/types/drawing";
import { getDrawingToolManifestEntry } from "../../src/types/drawingToolManifest";
import type { Projector } from "../../src/components/chart/drawing/drawingRenderer";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import { resolveDrawingToolbarTarget } from "../../src/components/chart/drawing/toolbar/drawingToolbarSelection";
import { buildDrawingSettingsCommit } from "../../src/components/chart/drawing/settings/drawingSettingsTransaction";
import { drawSelectionAxisHighlights } from "../../src/components/chart/drawing/tools/plugins/axisSelectionHighlights";
import "../../src/components/chart/drawing/tools/plugins/InfoLineTool";
import "../../src/components/chart/drawing/tools/plugins/TrendAngleTool";
import "../../src/components/chart/drawing/tools/plugins/ChannelVariantsTool";
import "../../src/components/chart/drawing/tools/plugins/PitchforkTools";

function mockContext() {
  const renderedText: string[] = [];
  const strokeStyles: string[] = [];
  const fillOps: number[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({
      width: text.length * 7,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3,
    }),
    fillText: (text: string) => {
      renderedText.push(text);
    },
    fill: () => {
      fillOps.push(1);
    },
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) {
      object[property as string] = value;
      if (property === "strokeStyle" && typeof value === "string") {
        strokeStyles.push(value);
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, renderedText, strokeStyles, fillOps };
}

const PROJ: Projector = {
  toX: (t) => t,
  toY: (p) => 500 - p,
  width: 800,
  height: 600,
  paneHeight: 572,
  barIntervalSeconds: 86400,
  language: "zh",
  market: { symbol: "BTCUSDT", candles: [], tickSize: 0.01, timeZone: "Asia/Shanghai" },
};

test("InfoLine renders TradingView Chinese bar-count and distance callouts", () => {
  const adapter = getTool("infoLine")!;
  const rec = mockContext();
  const drawing: Drawing = {
    id: "il-zh",
    tool: "infoLine",
    color: "#2962FF",
    lineWidth: 2,
    points: [
      { time: 100, price: 200 },
      { time: 100 + 86400 * 3, price: 250 },
    ],
  };
  adapter.render(rec.context, drawing, PROJ, false);
  assert.ok(rec.renderedText.some((txt) => txt.includes("3根K线")), JSON.stringify(rec.renderedText));
  assert.ok(rec.renderedText.some((txt) => txt.includes("距离:")), JSON.stringify(rec.renderedText));
});

test("TrendAngle extends hit-test and bounds cleanly when extend is set", () => {
  const adapter = getTool("trendAngle")!;
  const base: Drawing = {
    id: "ta-ext",
    tool: "trendAngle",
    color: "#2962FF",
    lineWidth: 2,
    points: [
      { time: 100, price: 200 },
      { time: 200, price: 200 },
    ],
  };
  assert.equal(adapter.hitTest(base, 450, 300, PROJ.toX, PROJ.toY).length, 0);
  const extended = { ...base, extend: "right" as const };
  assert.ok(adapter.hitTest(extended, 450, 300, PROJ.toX, PROJ.toY).some((h) => h.target === "body"));
});

test("FlatTopBottom & DisjointChannel respect channelBackground: false and extend", () => {
  const flatAdapter = getTool("flatTopBottom")!;
  const flat: Drawing = {
    id: "ftb",
    tool: "flatTopBottom",
    color: "#FF9800",
    fillColor: "#FF9800",
    channelBackground: false,
    lineWidth: 2,
    extend: "right",
    points: [
      { time: 100, price: 300 },
      { time: 200, price: 280 },
      { time: 100, price: 220 },
    ],
  };
  const recFlat = mockContext();
  flatAdapter.render(recFlat.context, flat, PROJ, false);
  assert.equal(recFlat.fillOps.length, 0, "channelBackground: false suppresses fill");
  assert.ok(flatAdapter.hitTest(flat, 450, 280, PROJ.toX, PROJ.toY).some((h) => h.target === "body"));

  const disjointAdapter = getTool("disjointChannel")!;
  const disjoint: Drawing = {
    id: "dc",
    tool: "disjointChannel",
    color: "#089981",
    fillColor: "#089981",
    channelBackground: false,
    lineWidth: 2,
    extend: "right",
    points: [
      { time: 100, price: 300 },
      { time: 200, price: 300 },
      { time: 100, price: 200 },
      { time: 200, price: 200 },
    ],
  };
  const recDisjoint = mockContext();
  disjointAdapter.render(recDisjoint.context, disjoint, PROJ, false);
  assert.equal(recDisjoint.fillOps.length, 0, "channelBackground: false suppresses fill");
  assert.ok(disjointAdapter.hitTest(disjoint, 450, 300, PROJ.toX, PROJ.toY).some((h) => h.target === "body"));
});

test("Parallel Channel & Pitchfork match TV level counts, 7-btn toolbar, per-level colors & variant commits", () => {
  assert.deepEqual(
    DEFAULT_CHANNEL_LEVELS.map((l) => [l.value, l.enabled]),
    [
      [-0.25, false],
      [0, true],
      [0.25, false],
      [0.5, true],
      [0.75, false],
      [1, true],
      [1.25, false],
    ],
  );
  const entry = getDrawingToolManifestEntry("pitchfork");
  const levels = ((entry.defaultProperties as { channelLevels?: readonly ChannelLevelConfig[] } | undefined)?.channelLevels ?? []).map((l) => ({ ...l }));
  assert.equal(levels.length, 9);
  assert.deepEqual(
    levels.filter((l) => l.enabled).map((l) => [l.value, l.color]),
    [
      [0.5, "#089981"],
      [1, "#2962FF"],
    ],
  );

  const forkDrawing: Drawing = {
    id: "pf-1",
    tool: "pitchfork",
    color: "#2962FF",
    lineWidth: 2,
    channelLevels: levels,
    points: [
      { time: 100, price: 200 },
      { time: 200, price: 280 },
      { time: 220, price: 140 },
    ],
  };
  const toolbarTarget = resolveDrawingToolbarTarget({
    drawings: [forkDrawing],
    selectedId: forkDrawing.id,
    selectedIds: new Set([forkDrawing.id]),
    templates: [],
  });
  assert.equal(toolbarTarget?.showFill, false, "TV pitchfork floating toolbar omits background fill");

  const rec = mockContext();
  getTool("pitchfork")!.render(rec.context, forkDrawing, PROJ, false);
  assert.ok(rec.strokeStyles.includes("#089981"), "0.5 level uses teal stroke by default");

  const commit = buildDrawingSettingsCommit({ ...forkDrawing, tool: "schiffPitchfork" }, forkDrawing);
  assert.deepEqual(commit?.after, { tool: "schiffPitchfork" });
});

test("Selection axis highlights render time & price endpoint pills for multi-point lines only", () => {
  const twoPt: Drawing = {
    id: "tl-sel",
    tool: "trendline",
    color: "#FF9800",
    lineWidth: 2,
    points: [
      { time: 1700000000, price: 200 },
      { time: 1700432000, price: 250 },
    ],
  };
  const proj: Projector = {
    ...PROJ,
    toX: (t) => (t - 1700000000) / 1000 + 100,
  };
  const rec = mockContext();
  drawSelectionAxisHighlights(rec.context, twoPt, proj);
  assert.ok(rec.renderedText.length >= 2, "paints time & price selection endpoint badges");

  const onePt: Drawing = { ...twoPt, id: "hl-sel", tool: "horizontal", points: [{ time: 1700000000, price: 200 }] };
  const recOne = mockContext();
  drawSelectionAxisHighlights(recOne.context, onePt, proj);
  assert.equal(recOne.renderedText.length, 0, "single-point tools own their own axis badges");
});
