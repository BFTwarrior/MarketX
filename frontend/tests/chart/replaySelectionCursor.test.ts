import assert from "node:assert/strict";
import test from "node:test";
import { replaySelectionCursorRoot } from "../../src/components/chart/replaySelectionCursor.js";

test("Replay cursor root is resolved from the owning chart element", () => {
  const expectedRoot = {} as HTMLElement;
  const queried: string[] = [];
  const chartElement = {
    closest(selector: string) {
      queried.push(selector);
      return expectedRoot;
    },
  } as unknown as HTMLElement;
  const chart = { chartElement: () => chartElement } as never;

  assert.equal(replaySelectionCursorRoot(chart), expectedRoot);
  assert.deepEqual(queried, ['[data-testid="price-chart-root"]']);
});

test("missing chart instance has no cursor root and no global fallback", () => {
  assert.equal(replaySelectionCursorRoot(null), null);
});
