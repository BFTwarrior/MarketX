import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/TrendLineTool";

const project = (value: number) => value;

const trendline: Drawing = {
  id: "trendline-hit-precision",
  tool: "trendline",
  color: "#2962ff",
  lineWidth: 2,
  points: [
    { time: 40, price: 100 },
    { time: 260, price: 100 },
  ],
};

test("trendline body hit area stays close to the visible stroke", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);

  const nearStroke = adapter.hitTest(trendline, 150, 105, project, project);
  const awayFromStroke = adapter.hitTest(trendline, 150, 107, project, project);

  assert.ok(nearStroke.some((hit) => hit.target === "body"));
  assert.equal(awayFromStroke.some((hit) => hit.target === "body"), false);
});
