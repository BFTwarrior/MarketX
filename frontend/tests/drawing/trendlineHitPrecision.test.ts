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

test("trendline body uses the shared 20 pixel open boundary on either side", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);

  // Stay clear of the midpoint and both anchor handles.
  for (const offset of [0, 5, 7, 19, 20, 21]) {
    for (const sign of [-1, 1]) {
      const hits = adapter.hitTest(trendline, 100, 100 + sign * offset, project, project);
      const body = hits.find((hit) => hit.target === "body");
      assert.equal(Boolean(body), offset < 20, `offset ${sign * offset}`);
      if (body) assert.equal(body.distance, offset);
    }
  }
});
