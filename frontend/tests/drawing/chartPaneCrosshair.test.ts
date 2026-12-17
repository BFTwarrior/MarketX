import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "jotai";

import { activateChartPaneAtom } from "../../src/store/chartPaneCommands";
import {
  crosshairAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  symbolAtom,
} from "../../src/store/chart/chartAtoms";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  createInitialChartPanes,
} from "../../src/store/replayLayoutStore";

test("chart activation clears crosshair only when the drawing context changes", () => {
  const store = createStore();
  const symbol = "BINANCE:BTCUSDT";
  const panes = createInitialChartPanes();
  panes[0] = { ...panes[0], symbol, initialized: true };
  panes[1] = { ...panes[1], symbol, initialized: true };

  store.set(chartLayoutPresetAtom, "two_horizontal");
  store.set(chartPanesAtom, panes);
  store.set(drawingLayoutIdAtom, "layout");
  store.set(drawingChartIdAtom, panes[0].id);
  store.set(symbolAtom, symbol);
  store.set(crosshairAtom, { time: 54321, candle: null });

  store.set(activateChartPaneAtom, 0);
  assert.equal(store.get(crosshairAtom)?.time, 54321);

  store.set(crosshairAtom, { time: 12345, candle: null });
  store.set(activateChartPaneAtom, 1);
  assert.equal(store.get(activeChartSlotAtom), 1);
  assert.equal(store.get(crosshairAtom), null);
});
