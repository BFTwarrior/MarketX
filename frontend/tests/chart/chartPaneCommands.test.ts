import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createStore } from "jotai/vanilla";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;
const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );

import type * as ReplayLayoutStore from "../../src/store/replayLayoutStore";
import type * as ChartPaneCommands from "../../src/store/chartPaneCommands";
import type * as ChartAtoms from "../../src/store/chart/chartAtoms";
import type * as MarketDataStore from "../../src/store/marketDataStore";
import type { MarketCandle } from "../../src/types";

const {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  chartSyncOptionsAtom,
  createInitialChartPanes,
  setChartLayoutPresetAtom,
  updatePaneSelection,
} = require("../../src/store/replayLayoutStore") as typeof ReplayLayoutStore;const {
  activateChartPaneAtom,
  isCurrentPaneProjection,
  setActivePaneTimeframeAtom,
} = require("../../src/store/chartPaneCommands") as typeof ChartPaneCommands;
const {
  symbolAtom,
  timeframeAtom,
  drawingChartIdAtom,
  candlesAtom,
  loadingAtom,
} = require("../../src/store/chart/chartAtoms") as typeof ChartAtoms;
const marketData = require("../../src/store/marketDataStore") as typeof MarketDataStore;

function marketCandle(time: number, close: number): MarketCandle {
  return { time, open: close - 1, high: close + 1, low: close - 2, close, volume: 10 };
}

function seedFourPanes() {
  let panes = createInitialChartPanes();
  const selections = [
    { symbol: "EURUSD", timeframe: "1m" as const },
    { symbol: "EURUSD", timeframe: "5m" as const },
    { symbol: "GBPUSD", timeframe: "15m" as const },
    { symbol: "EURUSD", timeframe: "1H" as const },
  ];
  for (const [slot, selection] of selections.entries()) {
    panes = updatePaneSelection(panes, slot, selection);
  }
  return panes;
}

test("active pane timeframe commands target each of four slots and respect sync off", () => {
  const store = createStore();
  store.set(chartPanesAtom, seedFourPanes());
  store.set(setChartLayoutPresetAtom, "grid_2x2");

  for (const [slot, timeframe] of [
    [0, "2m"],
    [1, "10m"],
    [2, "45m"],
    [3, "3H"],
  ] as const) {
    const before = store.get(chartPanesAtom).map((pane) => pane.timeframe);
    store.set(activateChartPaneAtom, slot);
    store.set(setActivePaneTimeframeAtom, timeframe);
    assert.equal(store.get(activeChartSlotAtom), slot);
    assert.equal(store.get(timeframeAtom), timeframe);
    assert.equal(store.get(chartPanesAtom)[slot]?.timeframe, timeframe);
    assert.deepEqual(
      store.get(chartPanesAtom).filter((pane) => pane.slot !== slot).map((pane) => pane.timeframe),
      before.filter((_, index) => index !== slot),
    );
  }
});

test("custom 7m interval reaches the active pane instead of falling back to 15m", () => {
  const store = createStore();
  const panes = updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  });
  store.set(chartPanesAtom, panes);
  store.set(setChartLayoutPresetAtom, "single");
  store.set(activateChartPaneAtom, 0);

  store.set(setActivePaneTimeframeAtom, "7m");

  assert.equal(store.get(timeframeAtom), "7m");
  assert.equal(store.get(chartPanesAtom)[0]?.timeframe, "7m");
  assert.notEqual(store.get(chartPanesAtom)[0]?.timeframe, "15m");
});

test("timeframe sync propagates only to visible initialized panes", () => {
  const store = createStore();
  const seeded = updatePaneSelection(seedFourPanes(), 1, {
    symbol: "USDJPY",
    timeframe: "5m",
  });
  store.set(chartPanesAtom, seeded);
  store.set(setChartLayoutPresetAtom, "two_vertical");
  store.set(activateChartPaneAtom, 1);
  store.set(chartSyncOptionsAtom, { ...store.get(chartSyncOptionsAtom), timeframe: true });

  store.set(setActivePaneTimeframeAtom, "30m");

  assert.deepEqual(store.get(chartPanesAtom).map(({ symbol, timeframe }) => ({ symbol, timeframe })), [
    { symbol: "EURUSD", timeframe: "30m" },
    { symbol: "USDJPY", timeframe: "30m" },
    { symbol: "GBPUSD", timeframe: "15m" },
    { symbol: "EURUSD", timeframe: "1H" },
  ]);
  assert.equal(store.get(symbolAtom), "USDJPY");
});

test("pane activation atomically projects that pane and its drawing context", () => {
  const store = createStore();
  const panes = seedFourPanes();
  store.set(chartPanesAtom, panes);
  store.set(setChartLayoutPresetAtom, "grid_2x2");
  store.set(activateChartPaneAtom, 2);

  assert.equal(store.get(activeChartSlotAtom), 2);
  assert.equal(store.get(symbolAtom), "GBPUSD");
  assert.equal(store.get(timeframeAtom), "15m");
  assert.equal(store.get(drawingChartIdAtom), panes[2]?.id);
});

test("legacy projection rejects a captured slot or timeframe after current state changes", () => {
  assert.equal(
    isCurrentPaneProjection(
      { slot: 1, symbol: "EURUSD", timeframe: "5m" },
      { slot: 2, symbol: "EURUSD", timeframe: "1m" },
    ),
    false,
  );
  assert.equal(
    isCurrentPaneProjection(
      { slot: 2, symbol: "EURUSD", timeframe: "1m" },
      { slot: 2, symbol: "EURUSD", timeframe: "1m" },
    ),
    true,
  );
});

test("timeframe command atomically projects an existing target cache series", () => {
  const store = createStore();
  store.set(chartPanesAtom, seedFourPanes());
  store.set(setChartLayoutPresetAtom, "grid_2x2");
  store.set(symbolAtom, "EURUSD");
  store.set(timeframeAtom, "1m");
  store.set(candlesAtom, [marketCandle(60, 1.1)]);
  const cachedSeries = [marketCandle(300, 1.2), marketCandle(600, 1.3)];
  store.set(marketData.candlesAtom, { "EURUSD:5m": cachedSeries });

  const observedSeries: MarketCandle[][] = [];
  const unsubscribe = store.sub(candlesAtom, () => {
    observedSeries.push(store.get(candlesAtom));
  });

  store.set(setActivePaneTimeframeAtom, "5m");

  assert.equal(store.get(candlesAtom), cachedSeries);
  assert.equal(store.get(marketData.marketCandleSeriesAtom("EURUSD", "5m")), cachedSeries);
  assert.equal(store.get(loadingAtom), false);
  assert.deepEqual(observedSeries, [cachedSeries]);
  unsubscribe();
});

test("pane activation atomically projects that pane's existing cache series", () => {
  const store = createStore();
  store.set(chartPanesAtom, seedFourPanes());
  store.set(setChartLayoutPresetAtom, "grid_2x2");
  store.set(symbolAtom, "EURUSD");
  store.set(timeframeAtom, "1m");
  store.set(candlesAtom, [marketCandle(60, 1.1)]);
  const cachedSeries = [marketCandle(300, 1.2)];
  store.set(marketData.candlesAtom, { "EURUSD:5m": cachedSeries });

  store.set(activateChartPaneAtom, 1);

  assert.equal(store.get(timeframeAtom), "5m");
  assert.equal(store.get(candlesAtom), cachedSeries);
  assert.equal(store.get(loadingAtom), false);
});

test("a cold timeframe command keeps the candle view empty and loading", () => {
  const store = createStore();
  store.set(chartPanesAtom, seedFourPanes());
  store.set(setChartLayoutPresetAtom, "grid_2x2");
  store.set(symbolAtom, "EURUSD");
  store.set(timeframeAtom, "1m");
  const previousTimeframeSeries = [marketCandle(60, 1.1)];
  store.set(candlesAtom, previousTimeframeSeries);
  store.set(marketData.candlesAtom, { "EURUSD:1m": previousTimeframeSeries });

  store.set(setActivePaneTimeframeAtom, "2m");

  assert.deepEqual(store.get(candlesAtom), []);
  assert.notEqual(store.get(candlesAtom), previousTimeframeSeries);
  assert.equal(store.get(loadingAtom), true);
});
