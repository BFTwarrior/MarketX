import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import {
  getDrawingToolManifestEntry,
  type DrawingTool,
} from "../../src/types/drawingToolManifest";
import { getDrawingSettingsSchema } from "../../src/components/chart/drawing/settings/drawingSettingsSchema";
import { resolveDrawingCreationDefaults } from "../../src/components/chart/drawing/settings/drawingToolPreferences";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/RayTool";
import "../../src/components/chart/drawing/tools/plugins/ExtendedLineTool";
import "../../src/components/chart/drawing/tools/plugins/TrendAngleTool";
import "../../src/components/chart/drawing/tools/plugins/HorizRayTool";
import "../../src/components/chart/drawing/tools/plugins/CrossLineTool";
import "../../src/components/chart/drawing/tools/plugins/InfoLineTool";
import "../../src/components/chart/drawing/tools/plugins/ChannelTool";
import "../../src/components/chart/drawing/tools/plugins/ChannelVariantsTool";
import "../../src/components/chart/drawing/tools/plugins/DataDrivenTools";
import "../../src/components/chart/drawing/tools/plugins/PitchforkTools";

/**
 * Five-layer TradingView parity baseline for the line / channel / pitchfork
 * groups. Values were captured from the live charting library on 2026-10-25
 * (`createLineToolProperties`, `LineToolPitchfork` pane views and the official
 * toolbar glyphs) — see the five-layer drawing-tool reverse-engineering note.
 */
const TOOLS = [
  "ray", "infoLine", "extendedLine", "trendAngle", "horizRay", "crossLine",
  "channel", "regressionTrend", "flatTopBottom", "disjointChannel",
  "pitchfork", "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork",
] as const satisfies readonly DrawingTool[];

const projector = { toX: (n: number) => n, toY: (n: number) => n, width: 800, height: 600 };

function defaults(tool: DrawingTool): Partial<Drawing> {
  return resolveDrawingCreationDefaults(tool, undefined, "#2962FF");
}

function drawing(tool: DrawingTool, points: Drawing["points"]): Drawing {
  return {
    id: `parity-${tool}`,
    tool,
    color: "#2962FF",
    lineWidth: 2,
    points,
  };
}

function context(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  return new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

test("TV factory colours, widths and fills are the creation defaults", () => {
  const expected: Partial<Record<DrawingTool, Partial<Drawing>>> = {
    ray: { color: "#2962FF", lineWidth: 2, extend: "right", fontSize: 14 },
    extendedLine: { color: "#2962FF", lineWidth: 2, extend: "both", fontSize: 14 },
    trendAngle: { color: "#2962FF", lineWidth: 2, extend: "none", fontSize: 12 },
    infoLine: { color: "#2962FF", lineWidth: 2, fontSize: 14, alwaysShowLineStats: true },
    horizRay: { color: "#2962FF", lineWidth: 2, fontSize: 12 },
    crossLine: { color: "#2962FF", lineWidth: 2 },
    channel: { color: "#2962FF", lineWidth: 2, fillColor: "#2962FF", opacity: 0.2, channelBackground: true },
    regressionTrend: { lineWidth: 2 },
    // TV paints these two channel variants in orange / green, not the accent blue.
    flatTopBottom: { color: "#FF9800", lineWidth: 2, fillColor: "#FF9800", opacity: 0.2, fontSize: 12 },
    disjointChannel: { color: "#089981", lineWidth: 2, fillColor: "#089981", opacity: 0.2, fontSize: 12 },
    pitchfork: { color: "#2962FF", lineWidth: 2, fillColor: "#2962FF", opacity: 0.2, channelBackground: true },
    schiffPitchfork: { color: "#2962FF", fillColor: "#2962FF", opacity: 0.2 },
    modifiedSchiffPitchfork: { color: "#2962FF", fillColor: "#2962FF", opacity: 0.2 },
    insidePitchfork: { color: "#2962FF", fillColor: "#2962FF", opacity: 0.2 },
  };
  for (const tool of TOOLS) {
    const resolved = defaults(tool);
    for (const [key, value] of Object.entries(expected[tool] ?? {})) {
      assert.deepEqual(
        (resolved as Record<string, unknown>)[key],
        value,
        `${tool}: default ${key}`,
      );
    }
  }
});

test("settings panels expose the same sections as TradingView per family", () => {
  const required: Partial<Record<DrawingTool, readonly string[]>> = {
    ray: ["line", "text", "trendline-parity"],
    extendedLine: ["line", "text", "trendline-parity"],
    // Live cn.tradingview.com Trend Angle omits the Text tab and text-color button.
    trendAngle: ["line", "trendline-parity"],
    infoLine: ["line"],
    horizRay: ["line", "price-label"],
    crossLine: ["line", "price-label", "time-label"],
    channel: ["line", "fill", "channel-levels"],
    flatTopBottom: ["line", "fill"],
    disjointChannel: ["line", "fill"],
    regressionTrend: ["regression-inputs", "regression-style"],
    pitchfork: ["line", "fill", "channel-levels"],
  };
  const toolsWithoutCoordinates = new Set<DrawingTool>(["flatTopBottom", "disjointChannel"]);
  for (const tool of TOOLS) {
    const schema = getDrawingSettingsSchema(tool);
    const ids = new Set(schema.sections.map((section) => section.id));
    for (const section of required[tool] ?? []) {
      assert.ok(ids.has(section as never), `${tool}: ${section} section`);
    }
    assert.equal(
      schema.tabs.includes("coordinates"),
      !toolsWithoutCoordinates.has(tool),
      `${tool}: coordinates tab`,
    );
    assert.ok(schema.tabs.includes("visibility"), `${tool}: visibility tab`);
  }
  assert.equal(getDrawingSettingsSchema("trendAngle").hasFeature("text"), false);
});

test("handle topology matches the official TradingView glyphs", () => {
  const anchors = (tool: DrawingTool, points: Drawing["points"]) =>
    getTool(tool)!.getAnchors(drawing(tool, points), projector.toX, projector.toY);
  const p2 = [{ time: 100, price: 100 }, { time: 300, price: 160 }];
  const p3 = [...p2, { time: 200, price: 60 }];
  const p4 = [...p3, { time: 320, price: 80 }];

  assert.deepEqual(anchors("ray", p2).map((a) => a.index), [0, 1], "ray: 2 handles");
  assert.deepEqual(anchors("extendedLine", p2).map((a) => a.index), [0, 1], "extended line: 2 handles");
  assert.deepEqual(anchors("trendAngle", p2).map((a) => a.index), [0, 1], "trend angle: 2 handles");
  assert.deepEqual(anchors("horizRay", p2.slice(0, 1)).map((a) => a.index), [0], "horizontal ray: 1 handle");
  assert.deepEqual(anchors("crossLine", p2.slice(0, 1)).map((a) => a.index), [0], "crossline: 1 handle");
  assert.deepEqual(anchors("regressionTrend", p2).map((a) => a.index), [0, 1], "regression: 2 handles");

  const channel = anchors("channel", p3);
  assert.deepEqual(channel.map((a) => a.index), [0, 1, 2], "parallel channel: 3 handles");
  // TV pins the third handle onto the offset side instead of the raw click.
  assert.deepEqual(
    { x: channel[2].x, y: channel[2].y },
    { x: 200, y: 60 },
    "channel offset handle sits on the parallel line",
  );

  const flat = anchors("flatTopBottom", p3);
  assert.deepEqual(flat.map((a) => a.index), [0, 1, 2, 3], "flat top/bottom: 4 handles");
  assert.deepEqual(
    flat.slice(2).map((a) => ({ x: a.x, y: a.y })),
    [{ x: 100, y: 60 }, { x: 300, y: 60 }],
    "flat level handles sit at both ends of the horizontal side",
  );

  assert.deepEqual(anchors("disjointChannel", p4).map((a) => a.index), [0, 1, 2, 3], "disjoint channel: 4 handles");
  for (const fork of ["pitchfork", "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork"] as const) {
    assert.deepEqual(anchors(fork, p3).map((a) => a.index), [0, 1, 2], `${fork}: 3 handles`);
  }
});

test("pitchfork medians follow TradingView's per-variant definition", () => {
  // A=(100,100) B=(300,200) C=(340,120): mid(B,C)=(320,160), mid(A,B)=(200,150).
  const points = [
    { time: 100, price: 100 },
    { time: 300, price: 200 },
    { time: 340, price: 120 },
  ];
  const hitsBody = (tool: DrawingTool, x: number, y: number) =>
    getTool(tool)!
      .hitTest({ ...drawing(tool, points), channelLevels: [{ value: 1, enabled: true }] }, x, y, projector.toX, projector.toY)
      .some((hit) => hit.target === "body");

  // Standard: median leaves A towards mid(B,C): at x=122 the median sits at y=106.
  assert.ok(hitsBody("pitchfork", 122, 106), "standard median starts at A");
  assert.ok(!hitsBody("pitchfork", 122, 151), "standard median is not anchored at a shifted base");

  // Schiff: origin keeps A's time at the A/B price midpoint (100,150).
  assert.ok(hitsBody("schiffPitchfork", 122, 151), "Schiff median starts at (A.time, mid price)");
  // Modified Schiff: origin is the A/B midpoint in both axes (200,150), so its
  // median does not exist anywhere left of x=200 while the Schiff one does.
  assert.ok(hitsBody("modifiedSchiffPitchfork", 290, 157.5), "Modified Schiff starts at mid(A,B)");
  assert.ok(
    !hitsBody("modifiedSchiffPitchfork", 122, 151),
    "Modified Schiff does not use the Schiff origin",
  );

  // Inside: median runs from mid(A,B) to C.
  assert.ok(hitsBody("insidePitchfork", 200, 150), "Inside median starts at mid(A,B)");
  assert.ok(hitsBody("insidePitchfork", 300, 128.57), "Inside median ends at C");
});

test("pitchfork levels render symmetric parallel rays through B and C", () => {
  const fork = {
    ...drawing("pitchfork", [
      { time: 100, price: 100 },
      { time: 300, price: 200 },
      { time: 340, price: 120 },
    ]),
    channelLevels: [{ value: 1, enabled: true }],
  };
  const adapter = getTool("pitchfork")!;
  // Half of B-C = (20, -40); the level pair is anchored at mid(B,C) ± that
  // vector, i.e. exactly on B and C, and runs parallel to the median.
  assert.ok(
    adapter.hitTest(fork, 300, 200, projector.toX, projector.toY).some((hit) => hit.target === "body"),
    "level through B is selectable",
  );
  assert.ok(
    adapter.hitTest(fork, 340, 120, projector.toX, projector.toY).some((hit) => hit.target === "body"),
    "level through C is selectable",
  );
  assert.ok(
    adapter.hitTest(fork, 322, 206, projector.toX, projector.toY).some((hit) => hit.target === "body"),
    "level rays extend to the right",
  );
});
