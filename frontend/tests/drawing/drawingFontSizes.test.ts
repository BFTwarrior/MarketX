import assert from "node:assert/strict";
import { test } from "node:test";

import { DRAWING_FONT_SIZES } from "../../src/components/chart/drawingFontSizes";

test("drawing font-size menu matches TradingView options", () => {
  assert.deepEqual(DRAWING_FONT_SIZES, [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40]);
});
