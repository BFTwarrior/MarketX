import assert from "node:assert/strict";
import test from "node:test";
import {
  NativePriceAxis,
  buildPriceTicks,
  resolveHystereticPriceStep,
  isPriceLabelVisible,
  resolveNativePriceGrid,
  resolvePriceStep,
  shouldShowNativePriceAxisLabels,
} from "../../src/components/chart/nativePriceAxis";

const GRID_PANE_HEIGHT = 350;
const GRID_PANE_WIDTH = 1200;
const GRID_MIN_PRICE = 0;
const GRID_MAX_PRICE = 100;

/**
 * An axis attached to a synthetic series whose price scale maps
 * [GRID_MIN_PRICE, GRID_MAX_PRICE] onto the full pane height, so the grid
 * renderer resolves a known number of ticks.
 */
function createPricedAxisForGrid(): NativePriceAxis {
  const axis = new NativePriceAxis(
    () => ({
      labelColor: "#0f0f0f",
      fontSize: 12,
      fontFamily: "sans-serif",
      gridColor: "#d5d5d5",
      gridDash: [1, 3],
      showGrid: true,
      showLabels: true,
    }),
    () => 0,
  );
  const priceToY = (price: number) =>
    GRID_PANE_HEIGHT - ((price - GRID_MIN_PRICE) / (GRID_MAX_PRICE - GRID_MIN_PRICE)) * GRID_PANE_HEIGHT;
  const yToPrice = (y: number) =>
    GRID_MIN_PRICE + ((GRID_PANE_HEIGHT - y) / GRID_PANE_HEIGHT) * (GRID_MAX_PRICE - GRID_MIN_PRICE);
  axis.attached({
    series: {
      coordinateToPrice: (y: number) => yToPrice(y),
      priceToCoordinate: (price: number) => priceToY(price),
    },
    requestUpdate: () => {},
  } as never);
  return axis;
}

function createMediaSpaceTarget(context: unknown) {
  return {
    useMediaCoordinateSpace: (callback: (arg: unknown) => void) => {
      callback({ context, mediaSize: { width: GRID_PANE_WIDTH, height: GRID_PANE_HEIGHT } });
    },
  };
}

test("price-axis spacing follows the 35px TradingView density boundary", () => {
  assert.equal(resolvePriceStep(0.875), 40);
  assert.equal(resolvePriceStep(0.0875), 400);
  assert.equal(resolvePriceStep(0.1375), 250);
});

test("price-axis density switches at the nearest-step midpoints", () => {
  // These adjacent standard steps straddle the 35px target's nearest-step transition.
  assert.equal(resolvePriceStep(0.85), 40);
  assert.equal(resolvePriceStep(0.84), 50);
  assert.equal(resolvePriceStep(0.136), 250);
  assert.equal(resolvePriceStep(0.135), 400);
});

test("price-axis ticks use the observed 40-unit TradingView increment", () => {
  const result = buildPriceTicks(0, 100, 0.875, 0);
  assert.equal(result.step, 40);
  assert.deepEqual(result.ticks.map((tick) => tick.price), [0, 40, 80]);
});

test("light price-axis grid keeps TradingView defaults and honors configured overrides", () => {
  assert.deepEqual(
    resolveNativePriceGrid({ visible: true, color: "rgba(213, 213, 213, 1)" }, "dotted"),
    { gridColor: "rgba(213, 213, 213, 1)", gridDash: [1, 3], showGrid: true },
  );
  assert.deepEqual(
    resolveNativePriceGrid({ visible: true, color: "rgba(12, 34, 56, 0.35)" }, "dashed"),
    { gridColor: "rgba(12, 34, 56, 0.35)", gridDash: [2, 2], showGrid: true },
  );
  assert.deepEqual(
    resolveNativePriceGrid({ visible: false, color: "rgba(12, 34, 56, 0.6)" }, "solid"),
    { gridColor: "rgba(12, 34, 56, 0.6)", gridDash: [1, 0], showGrid: false },
  );
});

test("custom price labels follow the visibility setting only in the light theme", () => {
  assert.equal(shouldShowNativePriceAxisLabels("light", true), true);
  assert.equal(shouldShowNativePriceAxisLabels("light", false), false);
  assert.equal(shouldShowNativePriceAxisLabels("dark", true), true);
  assert.equal(shouldShowNativePriceAxisLabels("dark", false), false);
});

test("custom price-axis labels stay beneath crosshair labels", () => {
  const axis = new NativePriceAxis(
    () => ({
      labelColor: "#0f0f0f",
      fontSize: 12,
      fontFamily: "sans-serif",
      gridColor: "#d5d5d5",
      gridDash: [1, 3],
      showGrid: true,
      showLabels: true,
    }),
    () => 2,
  );

  assert.equal(axis.priceAxisPaneViews()[0]?.zOrder?.(), "normal");
});

test("hysteresis enforces the 34px floor while holding step-downs in the deadband", () => {
  // 0.84 drops 40 below the 34px floor (33.6px), so hysteresis steps up to 50 immediately.
  assert.equal(resolvePriceStep(0.84), 50);
  assert.equal(resolveHystereticPriceStep(0.84, 40), 50);
  // Stepping down from 50 to 40 waits until 40 clears the 40px deadband (pxPerUnit >= 1).
  assert.equal(resolvePriceStep(0.86), 40);
  assert.equal(resolveHystereticPriceStep(0.86, 50), 50);
});

test("hysteresis releases the step once the label gap leaves the band", () => {
  assert.equal(resolvePriceStep(0.5), 100);
  assert.equal(resolveHystereticPriceStep(0.5, 40), 100);
  assert.equal(resolvePriceStep(1), 40);
  assert.equal(resolveHystereticPriceStep(1, 50), 40);
});

test("hysteresis falls back to minimum-gap step when there is no previous step", () => {
  for (const pxPerUnit of [0.56, 0.77, 0.85, 0.875, 0.95, 1.19]) {
    assert.equal(
      resolveHystereticPriceStep(pxPerUnit, null),
      resolvePriceStep(pxPerUnit),
      `first frame at pxPerUnit=${pxPerUnit} must match resolvePriceStep`,
    );
  }
});

test("hysteresis removes the flicker a slow drag produces at the boundary", () => {
  // Dragging across 34/40 = 0.85 makes unguarded resolvePriceStep flip between 50 and 40.
  const jitter = [0.845, 0.855, 0.845, 0.855, 0.845, 0.855, 0.845, 0.855];

  let nearestStep: number | null = null;
  let nearestSwitches = 0;
  for (const pxPerUnit of jitter) {
    const step = resolvePriceStep(pxPerUnit);
    if (nearestStep !== null && step !== nearestStep) nearestSwitches += 1;
    nearestStep = step;
  }

  let hystereticStep: number | null = null;
  let hystereticSwitches = 0;
  for (const pxPerUnit of jitter) {
    const step = resolveHystereticPriceStep(pxPerUnit, hystereticStep);
    if (hystereticStep !== null && step !== hystereticStep) hystereticSwitches += 1;
    hystereticStep = step;
  }

  assert.ok(nearestSwitches > 0, "the fixture must reproduce the flicker");
  assert.equal(hystereticSwitches, 0);
});

test("buildPriceTicks honours the supplied previous step", () => {
  // Same range and zoom: 0.86 resolves to 40 on a cold start, but holds 50 inside the deadband.
  assert.equal(buildPriceTicks(0, 100, 0.86, 0).step, 40);
  const held = buildPriceTicks(0, 100, 0.86, 0, 50);
  assert.equal(held.step, 50);
  assert.deepEqual(held.ticks.map((tick) => tick.price), [0, 50, 100]);
});

test("grid uses one pattern fill per line when the host can build a tile", () => {
  const axis = createPricedAxisForGrid();

  let fillRectCalls = 0;
  let createPatternCalls = 0;
  let tileFillCalls = 0;
  const patternFills: Array<[number, number, number, number]> = [];

  const context = {
    save: () => {},
    restore: () => {},
    fillRect: (x: number, y: number, w: number, h: number) => {
      fillRectCalls += 1;
      patternFills.push([x, y, w, h]);
    },
    createPattern: () => {
      createPatternCalls += 1;
      return { pattern: true };
    },
    set fillStyle(_value: unknown) {},
    get fillStyle() { return "#d5d5d5"; },
  };

  const originalOffscreenCanvas = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
  class StubOffscreenCanvas {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return {
        clearRect: () => {},
        fillRect: () => { tileFillCalls += 1; },
        set fillStyle(_value: unknown) {},
      };
    }
  }
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = StubOffscreenCanvas;
  try {
    const gridRenderer = axis.paneViews()[0]?.renderer();
    assert.ok(gridRenderer, "grid renderer must exist");
    gridRenderer.draw(createMediaSpaceTarget(context) as never);
  } finally {
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = originalOffscreenCanvas;
  }

  // One tile build, one createPattern, one tile fill: the dash run is baked once.
  assert.equal(createPatternCalls, 1);
  assert.equal(tileFillCalls, 1);

  // Then one full-width fill per grid line, not one fill per dash.
  const expectedTickCount = buildPriceTicks(0, 100, GRID_PANE_HEIGHT / 100, 0).ticks.length;
  assert.equal(fillRectCalls, expectedTickCount);
  for (const [x, , w] of patternFills) {
    assert.equal(x, 0);
    assert.equal(w, GRID_PANE_WIDTH);
  }
});

test("grid falls back to the per-dash loop when the host has no tile canvas", () => {
  const axis = createPricedAxisForGrid();

  let fillRectCalls = 0;
  let createPatternCalls = 0;
  const context = {
    save: () => {},
    restore: () => {},
    fillRect: () => { fillRectCalls += 1; },
    createPattern: () => {
      createPatternCalls += 1;
      return { pattern: true };
    },
    set fillStyle(_value: unknown) {},
    get fillStyle() { return "#d5d5d5"; },
  };

  const originalOffscreenCanvas = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
  const originalDocument = (globalThis as { document?: unknown }).document;
  delete (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
  delete (globalThis as { document?: unknown }).document;
  try {
    const gridRenderer = axis.paneViews()[0]?.renderer();
    assert.ok(gridRenderer, "grid renderer must exist");
    gridRenderer.draw(createMediaSpaceTarget(context) as never);
  } finally {
    if (originalOffscreenCanvas !== undefined) {
      (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = originalOffscreenCanvas;
    }
    if (originalDocument !== undefined) {
      (globalThis as { document?: unknown }).document = originalDocument;
    }
  }

  // No tile means no pattern, but the grid must still paint every dash.
  assert.equal(createPatternCalls, 0);
  const expectedTickCount = buildPriceTicks(0, 100, GRID_PANE_HEIGHT / 100, 0).ticks.length;
  const dashesPerLine = Math.ceil(GRID_PANE_WIDTH / 4);
  assert.equal(fillRectCalls, expectedTickCount * dashesPerLine);
});


test("price-axis enforces the 34px TradingView minimum label gap floor", () => {
  const cases: Array<[number, number]> = [
    [0.78, 50],
    [0.54, 100],
    [0.5, 100],
    [0.108, 400],
    [0.00956, 4000],
  ];
  for (const [pxPerUnit, expectedStep] of cases) {
    const step = resolvePriceStep(pxPerUnit);
    assert.equal(step, expectedStep);
    assert.ok(
      step * pxPerUnit >= 34,
      `expected gap >= 34px for pxPerUnit=${pxPerUnit}, got ${step * pxPerUnit}`,
    );
  }
});

test("hysteresis never holds a step below the 34px minimum gap floor", () => {
  assert.equal(resolveHystereticPriceStep(0.77, 40), 50);
  assert.equal(resolveHystereticPriceStep(0.88, 50), 50);
});

test("top and bottom edge labels narrower than half the font height are clipped", () => {
  assert.equal(isPriceLabelVisible(2, 600, 12), false);
  assert.equal(isPriceLabelVisible(5, 600, 12), false);
  assert.equal(isPriceLabelVisible(6, 600, 12), true);
  assert.equal(isPriceLabelVisible(594, 600, 12), true);
  assert.equal(isPriceLabelVisible(595, 600, 12), false);
});

test("price ticks emphasize whole units at a 0.20 interval and keep minor labels regular", () => {
  const { ticks } = buildPriceTicks(338, 340.2, 266, 2);
  assert.deepEqual(ticks.filter((tick) => tick.major).map((tick) => tick.text),
    ["338.00", "339.00", "340.00"]);
  assert.equal(ticks.length, 12);
});

test("zooming below an instrument's price increment does not repeat a label", () => {
  const { ticks } = buildPriceTicks(0.28, 0.32, 30000, 2);
  assert.deepEqual(ticks.map((tick) => tick.text), ["0.28", "0.29", "0.30", "0.31", "0.32"]);
});

test("the left and right price axes mirror their outer text margin", () => {
  for (const side of ["left", "right"] as const) {
    const axis = createPricedAxisForGrid();
    const theme = axis.readTheme();
    axis.readTheme = () => ({ ...theme, side });
    const labels: number[] = [];
    const ctx = {
      save() {}, restore() {}, textAlign: "",
      fillText(_text: string, x: number) { labels.push(x); },
    };
    axis.priceAxisPaneViews()[0].renderer()!.draw(createMediaSpaceTarget(ctx) as never);
    assert.equal(ctx.textAlign, side);
    assert.ok(labels.length);
    assert.equal(labels[0], side === "left" ? 8 : GRID_PANE_WIDTH - 8);
  }
});
