import assert from "node:assert/strict";
import { test } from "node:test";

import { DRAWING_TOOL_MANIFEST, type DrawingTool } from "../../src/types/drawingToolManifest";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/adapters";
import { ICON_CATALOG, STICKER_CATALOG } from "../../src/types/emojiCatalog";
import { cypherPriceRatios } from "../../src/components/chart/drawing/tools/plugins/LabeledPatternTools";
import { sampleSineLine } from "../../src/components/chart/drawing/tools/plugins/SineLineTool";

const EXPECTED_NEW_TOOLS = [
  "anchoredNote",
  "cypherPattern",
  "sineLine",
  "gannSquareFixed",
] as const;

test("each missing TradingView drawing tool is registered and has a production adapter", () => {
  const ids = new Set<string>(DRAWING_TOOL_MANIFEST.map((entry) => entry.id));
  for (const id of EXPECTED_NEW_TOOLS) {
    assert.ok(ids.has(id), `${id} must be in the drawing manifest`);
    assert.equal(getTool(id as DrawingTool)?.tool, id, `${id} must have a production adapter`);
  }
});

test("Cypher and sine tools declare their documented anchor counts", () => {
  const byId = new Map(DRAWING_TOOL_MANIFEST.map((entry) => [entry.id, entry]));
  assert.equal(byId.get("cypherPattern" as never)?.minPoints, 5);
  assert.equal(byId.get("cypherPattern" as never)?.maxPoints, 5);
  assert.equal(byId.get("sineLine" as never)?.minPoints, 2);
  assert.equal(byId.get("sineLine" as never)?.minPoints, 2);
  assert.equal(byId.get("gannSquareFixed" as never)?.minPoints, 2);
  const zoom = byId.get("zoomIn" as never);
  assert.equal(zoom?.persistent, false);
  assert.equal(zoom?.modeInteraction, "zoom-in");
});

test("the existing picker catalog already contains icon and sticker choices", () => {
  // These are selection kinds in the existing unified EmojiTool, not absent
  // drawing objects that need duplicate persisted tool IDs.
  assert.ok(ICON_CATALOG.length > 0);
  assert.ok(STICKER_CATALOG.length > 0);
});

test("Cypher ratios use XA for B/C and XC for D, and reject degenerate reference legs", () => {
  const points = [
    { time: 0, price: 100 },
    { time: 10, price: 200 },
    { time: 20, price: 150 },
    { time: 30, price: 230 },
    { time: 40, price: 132.5 },
  ];
  assert.deepEqual(cypherPriceRatios(points), {
    bOverXa: 0.5,
    cOverXa: 1.3,
    dOverXc: 0.75,
  });
  assert.equal(cypherPriceRatios([points[0], points[0], ...points.slice(2)]), null);
});

test("Sine Line second anchor defines the quarter-cycle amplitude and zero-width input is rejected", () => {
  const wave = sampleSineLine({ x: 10, y: 20 }, { x: 30, y: 40 }, 50);
  assert.equal(wave[0].x, 10);
  assert.ok(Math.abs(wave.find((point) => point.x === 30)!.y - 40) < 1e-9);
  assert.ok(wave.some((point) => point.y < 40));
  assert.deepEqual(sampleSineLine({ x: 4, y: 2 }, { x: 4, y: 8 }, 50), []);
});
