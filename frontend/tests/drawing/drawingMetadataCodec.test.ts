import assert from "node:assert/strict";
import { test } from "node:test";

import { legacy } from "./legacyDrawingFixture";
import { decodeDrawing, encodeDrawing } from "../../src/components/chart/drawing/persistence/drawingCodec";

test("pressure-ready freeform points round-trip with normalized pressure", () => {
  const decoded = decodeDrawing({
    ...legacy,
    tool: "brush",
    points: [
      { time: 1, price: 2, pressure: -1 },
      { time: 2, price: 3, pressure: 0.75 },
      { time: 3, price: 4, pressure: 2 },
    ],
  });
  assert.deepEqual(decoded.drawing?.points.map((point) => point.pressure), [0, 0.75, 1]);
});

test("interval visibility is normalized at persistence boundaries", () => {
  const decoded = decodeDrawing({
    ...legacy,
    intervalVisibility: { timeframes: ["1D", "15m", "15m", "future"] },
  });
  assert.deepEqual(decoded.drawing?.intervalVisibility, {
    timeframes: ["15m", "1D"],
  });
  assert.deepEqual(encodeDrawing(decoded.drawing!).intervalVisibility, {
    timeframes: ["15m", "1D"],
  });
});

test("tick and Range chart visibility survive drawing persistence", () => {
  const decoded = decodeDrawing({
    ...legacy,
    intervalVisibility: {
      timeframes: ["5m"],
      showOnTicks: false,
      showOnRange: false,
    },
  });
  assert.deepEqual(decoded.drawing?.intervalVisibility, {
    timeframes: ["5m"],
    showOnTicks: false,
    showOnRange: false,
  });
  assert.deepEqual(encodeDrawing(decoded.drawing!).intervalVisibility, {
    timeframes: ["5m"],
    showOnTicks: false,
    showOnRange: false,
  });
});

test("object names and group metadata are normalized and persisted", () => {
  const decoded = decodeDrawing({
    ...legacy,
    name: "  Breakout line  ",
    group: { id: "  group-1  ", name: "  Setups  " },
  });
  assert.equal(decoded.drawing?.name, "Breakout line");
  assert.deepEqual(decoded.drawing?.group, { id: "group-1", name: "Setups" });
  assert.deepEqual(encodeDrawing(decoded.drawing!).group, { id: "group-1", name: "Setups" });

  const malformed = decodeDrawing({ ...legacy, name: 42, group: { id: "" } });
  assert.equal(malformed.drawing?.name, undefined);
  assert.equal(malformed.drawing?.group, undefined);
});

test("drawing sync scopes are normalized and historical payloads stay global", () => {
  assert.equal(decodeDrawing(legacy).drawing?.sync, undefined);
  const global = decodeDrawing({ ...legacy, sync: { mode: "global", symbol: " EURUSD " } });
  assert.deepEqual(global.drawing?.sync, { mode: "global", symbol: "EURUSD" });
  const layout = decodeDrawing({
    ...legacy,
    sync: { mode: "layout-symbol", symbol: "EURUSD", layoutId: " layout-a " },
  });
  assert.deepEqual(layout.drawing?.sync, {
    mode: "layout-symbol",
    symbol: "EURUSD",
    layoutId: "layout-a",
  });
  const chart = decodeDrawing({
    ...legacy,
    sync: { mode: "chart-only", symbol: "EURUSD", layoutId: "layout-a", chartId: "main" },
  });
  assert.deepEqual(encodeDrawing(chart.drawing!).sync, chart.drawing?.sync);
  assert.equal(decodeDrawing({ ...legacy, sync: { mode: "chart-only", symbol: "EURUSD" } }).drawing?.sync, undefined);
});

test("position execution links are sanitized and round-trip through backend payloads", () => {
  const decoded = decodeDrawing({
    ...legacy,
    id: "linked-long",
    tool: "long",
    points: [
      { time: 10, price: 100 },
      { time: 20, price: 110 },
      { time: 20, price: 95 },
    ],
    execution: {
      accountId: " mt5_account ",
      clientCommandId: " exec_place_123 ",
      status: "running",
      brokerOrderId: "501",
      brokerPositionId: "701",
      updatedAt: 200,
      unsafe: "<script>",
    },
  });
  assert.deepEqual(decoded.drawing?.execution, {
    accountId: "mt5_account",
    clientCommandId: "exec_place_123",
    status: "running",
    brokerOrderId: "501",
    brokerPositionId: "701",
    updatedAt: 200,
  });
  assert.deepEqual(
    encodeDrawing(decoded.drawing!).execution,
    decoded.drawing?.execution,
  );
  assert.equal(
    decodeDrawing({
      ...legacy,
      execution: { accountId: "x", clientCommandId: "y", status: "future" },
    }).drawing?.execution,
    undefined,
  );
});
