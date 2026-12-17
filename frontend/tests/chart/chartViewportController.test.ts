import assert from "node:assert/strict";
import { test } from "node:test";
import type { IChartApi, LogicalRange } from "lightweight-charts";
import { ChartViewportController } from "../../src/components/chart/chartViewportController";
import { installChartViewportHistory } from "../../src/components/chart/chartViewportHistory";
import { drawingCommandManager } from "../../src/components/chart/drawing/history/CommandManager";

function fakeChart(initial: LogicalRange = { from: 10, to: 40 } as LogicalRange) {
  let range: LogicalRange | null = initial;
  let handler: ((range: LogicalRange | null) => void) | null = null;
  let writes = 0;
  let resetCalls = 0;
  let priceScaleResetCalls = 0;
  const timeScale = {
    getVisibleLogicalRange: () => range,
    subscribeVisibleLogicalRangeChange: (next: typeof handler) => { handler = next; },
    unsubscribeVisibleLogicalRangeChange: () => { handler = null; },
    setVisibleLogicalRange: (next: LogicalRange) => {
      writes += 1;
      range = next;
      handler?.(next);
    },
    setVisibleRange: () => { writes += 1; },
    fitContent: () => {
      writes += 1;
      range = { from: 0, to: 100 } as LogicalRange;
      handler?.(range);
    },
    applyOptions: () => {},
    resetTimeScale: () => { resetCalls += 1; },
    scrollToRealTime: () => { resetCalls += 1; },
  };
  const chart = {
    timeScale: () => timeScale,
    panes: () => [{ getHTMLElement: () => null }],
    priceScale: () => ({
      setAutoScale: (enabled: boolean) => {
        if (enabled) priceScaleResetCalls += 1;
      },
    }),
  } as unknown as IChartApi;
  return {
    chart,
    emitUserRange(next: LogicalRange) {
      range = next;
      handler?.(next);
    },
    writes: () => writes,
    resetCalls: () => resetCalls,
    priceScaleResetCalls: () => priceScaleResetCalls,
  };
}

test("viewport controller skips value-equal programmatic ranges", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);

  assert.equal(
    controller.setLogicalRange({ from: 10, to: 40 } as LogicalRange, "time-navigation"),
    false,
  );
  assert.equal(fake.writes(), 0);
  assert.equal(fake.priceScaleResetCalls(), 1);
  assert.equal(controller.snapshot().programmaticWrites, 0);
  assert.equal(controller.snapshot().cause, "time-navigation");
  controller.destroy();
});

test("pointer drag records one history step before a chart style change", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  const chartInput = new EventTarget();
  const browserWindow = new EventTarget();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: browserWindow, configurable: true });
  fake.chart.panes = () => [];
  drawingCommandManager.clear();
  const stop = installChartViewportHistory(
    fake.chart,
    chartInput as unknown as HTMLElement,
    controller,
    () => "BTCUSDT:1D",
    () => undefined,
    () => {},
  );
  try {
    const pointer = (type: string) => Object.assign(new Event(type), {
      pointerType: "mouse", button: 0, pointerId: 1,
    });
    chartInput.dispatchEvent(pointer("pointerdown"));
    fake.emitUserRange({ from: 20, to: 50 } as LogicalRange);
    fake.emitUserRange({ from: 30, to: 60 } as LogicalRange);
    browserWindow.dispatchEvent(pointer("pointerup"));

    let style = "candles";
    drawingCommandManager.execute({
      label: "Change Chart Style",
      execute: () => { style = "line"; },
      undo: () => { style = "candles"; },
    });
    assert.equal(style, "line");
    assert.equal(drawingCommandManager.undo(), true);
    assert.equal(style, "candles");
    assert.deepEqual(controller.snapshot().logicalRange, { from: 30, to: 60 });
    assert.equal(drawingCommandManager.undo(), true);
    assert.deepEqual(controller.snapshot().logicalRange, { from: 10, to: 40 });
    assert.equal(drawingCommandManager.canUndo, false);
    assert.equal(drawingCommandManager.redo(), true);
    assert.deepEqual(controller.snapshot().logicalRange, { from: 30, to: 60 });
    assert.equal(drawingCommandManager.redo(), true);
    assert.equal(style, "line");
  } finally {
    stop();
    controller.destroy();
    drawingCommandManager.clear();
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("time navigation restores price auto-scale for every viewport operation", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);

  controller.setLogicalRange({ from: 20, to: 50 } as LogicalRange, "time-navigation");
  controller.setTimeRange(
    { from: 1, to: 2 } as Parameters<ChartViewportController["setTimeRange"]>[0],
    "time-navigation",
  );
  controller.fitContent("time-navigation");

  assert.equal(fake.priceScaleResetCalls(), 3);
  controller.destroy();
});

test("history restores preserve a manually adjusted price scale", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);

  controller.setLogicalRange({ from: 20, to: 50 } as LogicalRange, "history-prepend");

  assert.equal(fake.priceScaleResetCalls(), 0);
  controller.destroy();
});

test("viewport controller attributes programmatic and user mutations", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);

  controller.setLogicalRange({ from: 20, to: 60 } as LogicalRange, "history-prepend");
  assert.equal(controller.snapshot().cause, "history-prepend");
  assert.equal(controller.snapshot().programmaticWrites, 1);

  controller.beginUserInteraction();
  fake.emitUserRange({ from: 21, to: 61 } as LogicalRange);
  assert.equal(controller.snapshot().cause, "user");
  assert.equal(controller.snapshot().programmaticWrites, 1);
  assert.equal(controller.snapshot().revision, 3);
  controller.destroy();
});

test("viewport controller drops a stale deferred range restore", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  const expectedRevision = controller.snapshot().revision;

  controller.setLogicalRange({ from: 80, to: 110 } as LogicalRange, "time-navigation");

  assert.equal(
    controller.setLogicalRangeIfRevision(
      { from: 10, to: 40 } as LogicalRange,
      "history-prepend",
      expectedRevision,
    ),
    false,
  );
  assert.equal(fake.writes(), 1);
  assert.equal(controller.snapshot().cause, "time-navigation");
  controller.destroy();
});

test("viewport controller applies a deferred range when its revision is current", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  const expectedRevision = controller.snapshot().revision;

  assert.equal(
    controller.setLogicalRangeIfRevision(
      { from: 20, to: 50 } as LogicalRange,
      "history-prepend",
      expectedRevision,
    ),
    true,
  );
  assert.equal(fake.writes(), 1);
  assert.equal(controller.snapshot().cause, "history-prepend");
  controller.destroy();
});

test("viewport reset is one controller transaction", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  controller.reset({ rightOffset: 8, barSpacing: 8, minBarSpacing: 1.5 });

  assert.equal(controller.snapshot().cause, "reset");
  assert.equal(controller.snapshot().programmaticWrites, 1);
  assert.equal(fake.resetCalls(), 2);
  assert.equal(fake.priceScaleResetCalls(), 1);
  controller.destroy();
});

test("starting user input invalidates a deferred market reset before range notification", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  const expectedRevision = controller.snapshot().revision;

  controller.beginUserInteraction();

  assert.equal(
    controller.resetIfRevision(
      { rightOffset: 8, barSpacing: 8, minBarSpacing: 1.5 },
      "market-change",
      expectedRevision,
    ),
    false,
  );
  assert.equal(fake.resetCalls(), 0);
  assert.equal(controller.snapshot().cause, "user");
  assert.equal(controller.snapshot().revision, expectedRevision + 1);
  controller.destroy();
});

test("market changes use the same latest-price reset without masquerading as a user reset", () => {
  const fake = fakeChart();
  const controller = new ChartViewportController(fake.chart);
  controller.reset(
    { rightOffset: 8, barSpacing: 8, minBarSpacing: 1.5 },
    "market-change",
  );

  assert.equal(controller.snapshot().cause, "market-change");
  assert.equal(controller.snapshot().programmaticWrites, 1);
  assert.equal(fake.resetCalls(), 2);
  controller.destroy();
});

for (const waitForTimer of [false, true]) {
  test(`pending viewport drag belongs to its pane across a rapid switch (timer=${waitForTimer})`, async () => {
    const fake = fakeChart();
    fake.chart.panes = () => [];
    const controller = new ChartViewportController(fake.chart);
    const chartInput = Object.assign(new EventTarget(), { dataset: { historyScope: "left" } });
    const browserWindow = new EventTarget();
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", { value: browserWindow, configurable: true });
    drawingCommandManager.clear();
    drawingCommandManager.setScope("right");
    const stop = installChartViewportHistory(
      fake.chart, chartInput as unknown as HTMLElement, controller,
      () => "BTCUSDT:1D", () => undefined, () => {},
    );
    try {
      const pointer = (type: string) => Object.assign(new Event(type), {
        pointerType: "mouse", button: 0, pointerId: 1,
      });
      drawingCommandManager.setScope("left");
      chartInput.dispatchEvent(pointer("pointerdown"));
      fake.emitUserRange({ from: 30, to: 60 } as LogicalRange);
      browserWindow.dispatchEvent(pointer("pointerup"));
      drawingCommandManager.setScope("right");
      if (waitForTimer) await new Promise(resolve => setTimeout(resolve, 190));
      assert.equal(drawingCommandManager.undo(), false);
      assert.deepEqual(controller.snapshot().logicalRange, { from: 30, to: 60 });
      drawingCommandManager.setScope("left");
      assert.equal(drawingCommandManager.undo(), true);
      assert.deepEqual(controller.snapshot().logicalRange, { from: 10, to: 40 });
      assert.equal(drawingCommandManager.undo(), false);
      assert.equal(drawingCommandManager.redo(), true);
      assert.deepEqual(controller.snapshot().logicalRange, { from: 30, to: 60 });
    } finally {
      stop();
      controller.destroy();
      drawingCommandManager.clear();
      drawingCommandManager.setScope("");
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });
}
