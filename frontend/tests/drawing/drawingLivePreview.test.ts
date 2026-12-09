import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawing } from "../../src/types/drawing";
import {
  clearDrawingLivePreview,
  createDrawingLivePreviewToken,
  getDrawingLivePreviewSnapshot,
  mergeDrawingLivePreviews,
  publishDrawingLivePreview,
  subscribeDrawingLivePreview,
} from "../../src/components/chart/drawing/interaction/drawingLivePreview";

const source = { symbol: "EURUSD", layoutId: "layout-a", chartId: "pane-left" };

function drawing(id: string, mode: "chart-only" | "layout-symbol" | "global", points: Drawing["points"]): Drawing {
  return {
    id,
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 1,
    points,
    sync: mode === "global"
      ? { mode, symbol: source.symbol }
      : { mode, symbol: source.symbol, layoutId: source.layoutId, ...(mode === "chart-only" ? { chartId: source.chartId } : {}) },
  };
}

test("live geometry updates project per frame without mutating committed drawings", () => {
  const original = drawing("trend", "layout-symbol", [
    { time: 10, price: 1 },
    { time: 20, price: 2 },
  ]);
  const unrelated = drawing("other", "layout-symbol", [
    { time: 30, price: 3 },
    { time: 40, price: 4 },
  ]);
  const token = createDrawingLivePreviewToken();
  let notifications = 0;
  const unsubscribe = subscribeDrawingLivePreview(() => notifications++);

  try {
    publishDrawingLivePreview(token, source, [{
      ...original,
      points: [{ time: 11, price: 5 }, { time: 21, price: 6 }],
    }]);
    const firstFrame = mergeDrawingLivePreviews(
      [original, unrelated],
      getDrawingLivePreviewSnapshot(),
      { symbol: "EURUSD", layoutId: "layout-a" },
    );
    assert.deepEqual(firstFrame[0].points, [
      { time: 11, price: 5 },
      { time: 21, price: 6 },
    ]);
    assert.equal(firstFrame[1], unrelated);

    publishDrawingLivePreview(token, source, [{
      ...original,
      points: [{ time: 12, price: 7 }, { time: 22, price: 8 }],
    }]);
    const nextFrame = mergeDrawingLivePreviews(
      [original, unrelated],
      getDrawingLivePreviewSnapshot(),
      { symbol: "EURUSD", layoutId: "layout-a" },
    );
    assert.deepEqual(nextFrame[0].points, [
      { time: 12, price: 7 },
      { time: 22, price: 8 },
    ]);
    assert.deepEqual(original.points, [
      { time: 10, price: 1 },
      { time: 20, price: 2 },
    ]);
    assert.equal(notifications, 2);
  } finally {
    unsubscribe();
    clearDrawingLivePreview(token);
  }
});

test("projection respects chart-only, symbol, layout, and global scopes", () => {
  const token = createDrawingLivePreviewToken();
  const layout = drawing("layout", "layout-symbol", [{ time: 1, price: 2 }]);
  const global = drawing("global", "global", [{ time: 3, price: 4 }]);
  const chartOnly = drawing("local", "chart-only", [{ time: 5, price: 6 }]);
  const committed = [layout, global, chartOnly];
  try {
    publishDrawingLivePreview(token, source, [
      { ...layout, points: [{ time: 11, price: 12 }] },
      { ...global, points: [{ time: 13, price: 14 }] },
      { ...chartOnly, points: [{ time: 15, price: 16 }] },
    ]);
    const sameLayout = mergeDrawingLivePreviews(
      committed,
      getDrawingLivePreviewSnapshot(),
      {
        symbol: "EURUSD",
        layoutId: "layout-a",
      },
    );
    assert.deepEqual(sameLayout[0].points, [{ time: 11, price: 12 }]);
    assert.deepEqual(sameLayout[1].points, [{ time: 13, price: 14 }]);
    assert.deepEqual(sameLayout[2].points, chartOnly.points);

    const otherLayout = mergeDrawingLivePreviews(
      committed,
      getDrawingLivePreviewSnapshot(),
      {
        symbol: "EURUSD",
        layoutId: "layout-b",
      },
    );
    assert.deepEqual(otherLayout[0].points, layout.points);
    assert.deepEqual(otherLayout[1].points, [{ time: 13, price: 14 }]);
    assert.deepEqual(otherLayout[2].points, chartOnly.points);
    assert.deepEqual(
      mergeDrawingLivePreviews(committed, getDrawingLivePreviewSnapshot(), {
        symbol: "BTCUSDT",
        layoutId: "layout-a",
      }),
      committed,
    );
  } finally {
    clearDrawingLivePreview(token);
  }
});

test("cleanup is token-scoped and never resurrects an object absent from the target registry", () => {
  const committed = drawing("trend", "layout-symbol", [{ time: 1, price: 2 }]);
  const firstToken = createDrawingLivePreviewToken();
  const secondToken = createDrawingLivePreviewToken();
  try {
    publishDrawingLivePreview(firstToken, source, [{
      ...committed,
      points: [{ time: 2, price: 3 }],
    }]);
    publishDrawingLivePreview(secondToken, source, [{
      ...committed,
      points: [{ time: 3, price: 4 }],
    }]);
    clearDrawingLivePreview(firstToken);

    const snapshot = getDrawingLivePreviewSnapshot();
    assert.equal(snapshot.some((entry) => entry.token === secondToken), true);
    assert.deepEqual(
      mergeDrawingLivePreviews([committed], snapshot, {
        symbol: "EURUSD",
        layoutId: "layout-a",
      })[0].points,
      [{ time: 3, price: 4 }],
    );
    assert.deepEqual(
      mergeDrawingLivePreviews([], snapshot, {
        symbol: "EURUSD",
        layoutId: "layout-a",
      }),
      [],
    );
  } finally {
    clearDrawingLivePreview(firstToken);
    clearDrawingLivePreview(secondToken);
  }
});
