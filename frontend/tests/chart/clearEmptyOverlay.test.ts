import assert from "node:assert/strict";
import { test } from "node:test";

import { clearOverlayWhenCandlesEmpty } from "../../src/components/chart/runtime/clearEmptyOverlay";

test("clears an existing overlay when source candles become empty", () => {
  const writes: number[][] = [];
  const series = { setData: (data: number[]) => writes.push(data) };

  assert.equal(clearOverlayWhenCandlesEmpty(series, 0), true);
  assert.deepEqual(writes, [[]]);
});

test("keeps overlay data when source candles remain", () => {
  const writes: number[][] = [];
  const series = { setData: (data: number[]) => writes.push(data) };

  assert.equal(clearOverlayWhenCandlesEmpty(series, 2), false);
  assert.deepEqual(writes, []);
});
