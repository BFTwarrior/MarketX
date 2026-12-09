import assert from "node:assert/strict";
import test from "node:test";
import {
  MIN_VERT_GRID_GAP_PX,
  NativeTimeGrid,
  buildVerticalGridIndices,
  resolveHystereticBarStep,
  resolveNativeVerticalGrid,
  resolveVerticalGridBarStep,
} from "../../src/components/chart/nativeTimeGrid";

test("resolveVerticalGridBarStep keeps vertical gridlines >= 80px across zoom levels", () => {
  for (const barSpacing of [1.5, 3, 6, 10, 16, 28, 60]) {
    const step = resolveVerticalGridBarStep(barSpacing);
    const gapPx = step * barSpacing;
    assert.ok(
      gapPx >= MIN_VERT_GRID_GAP_PX - 1e-6,
      `barSpacing=${barSpacing} resolved step=${step} (${gapPx}px < ${MIN_VERT_GRID_GAP_PX}px)`,
    );
  }
});

test("resolveHystereticBarStep holds previous step inside the deadband to avoid zoom flicker", () => {
  // At barSpacing=6, step=15 gives 90px. Slightly zooming in to 6.2 -> 12*6.2=74.4 (< 94px deadband)
  // must hold step=15 instead of chattering down to 12.
  assert.equal(resolveHystereticBarStep(6.2, 15), 15);
  // Once zooming in enough that step=12 clears 80+14=94px (12*8=96px), it steps down cleanly.
  assert.equal(resolveHystereticBarStep(8.0, 15), 12);
  // Zooming out below minGap (15*5=75 < 80) immediately steps up.
  assert.equal(resolveHystereticBarStep(5.0, 15), 20);
});

test("buildVerticalGridIndices produces identical pixel density for 24/7 crypto and gapped FX", () => {
  const widthPx = 1200;
  const barSpacing = 6; // 200 visible bars regardless of session gaps
  const btc = buildVerticalGridIndices(0, 200, barSpacing);
  const audjpy = buildVerticalGridIndices(300, 500, barSpacing);
  assert.equal(btc.step, audjpy.step);
  assert.equal(btc.indices.length, audjpy.indices.length);
  const avgGapPx = widthPx / btc.indices.length;
  assert.ok(avgGapPx >= 80 && avgGapPx <= 120, `expected 80-120px avg gap, got ${avgGapPx}`);
});

test("resolveNativeVerticalGrid maps solid, dashed, and dotted styles cleanly", () => {
  assert.deepEqual(resolveNativeVerticalGrid({ visible: true, color: "#d5d5d5" }, "dotted"), {
    gridColor: "#d5d5d5",
    gridDash: [1, 3],
    showGrid: true,
  });
  assert.deepEqual(resolveNativeVerticalGrid({ visible: true, color: "#444" }, "solid").gridDash, [1, 0]);
  assert.deepEqual(resolveNativeVerticalGrid({ visible: false, color: "#444" }, "dashed").showGrid, false);
});

test("NativeTimeGrid paints crisp 1px vertical lines across visible logical range", () => {
  const fillCalls: Array<[number, number, number, number]> = [];
  const fakeContext = {
    save() {},
    restore() {},
    createPattern: () => null,
    fillRect(x: number, y: number, w: number, h: number) {
      fillCalls.push([x, y, w, h]);
    },
    fillStyle: "",
  };
  const fakeChart = {
    timeScale: () => ({
      getVisibleLogicalRange: () => ({ from: 0, to: 100 }),
      logicalToCoordinate: (idx: number) => idx * 6,
    }),
  };
  const grid = new NativeTimeGrid(() => ({
    gridColor: "#d5d5d5",
    gridDash: [1, 3],
    showGrid: true,
  }));
  grid.attached({
    chart: fakeChart as never,
    series: {} as never,
    horzScaleBehavior: {} as never,
    requestUpdate: () => {},
  });
  const view = grid.paneViews()[0];
  assert.equal(view.zOrder?.(), "bottom");
  view.renderer()?.draw({
    useMediaCoordinateSpace: (fn: (arg: { context: unknown; mediaSize: { width: number; height: number } }) => void) =>
      fn({ context: fakeContext, mediaSize: { width: 600, height: 400 } }),
  } as never);
  const cols = new Set(fillCalls.map(([x]) => x));
  // 600px / 100 bars => barSpacing=6 => step=15 => indices 0,15,30,45,60,75,90 => 7 vertical lines
  assert.equal(cols.size, 7);
});
