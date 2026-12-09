import assert from "node:assert/strict";
import test from "node:test";
import { formatSavedLayoutMetadata, selectLayoutRows } from "../../src/components/toolbar/savedLayoutList";

const rows = [
  { id: "b", name: "Beta", updatedAt: "2026-11-20T12:00:00Z" },
  { id: "d", name: "Delta", updatedAt: "2026-11-23T12:00:00Z" },
  { id: "a", name: "Alpha", updatedAt: "2026-11-21T12:00:00Z" },
  { id: "g", name: "Gamma", updatedAt: "2026-11-22T12:00:00Z" },
];

test("full layout list keeps all entries and sorts both ways by layout name", () => {
  assert.deepEqual(selectLayoutRows(rows, "", "nameAsc", "en").map((row) => row.id), ["a", "b", "d", "g"]);
  assert.deepEqual(selectLayoutRows(rows, "", "nameDesc", "en").map((row) => row.id), ["g", "d", "b", "a"]);
  assert.deepEqual(rows.map((row) => row.id), ["b", "d", "a", "g"]);
});

test("layout search filters by name and preserves the chosen date order", () => {
  assert.deepEqual(selectLayoutRows(rows, " AL ", "modifiedAsc").map((row) => row.id), ["a"]);
  assert.deepEqual(selectLayoutRows(rows, "a", "modifiedAsc").map((row) => row.id), ["b", "a", "g", "d"]);
  assert.deepEqual(selectLayoutRows(rows, "a", "modifiedDesc").map((row) => row.id), ["d", "g", "a", "b"]);
  assert.deepEqual(selectLayoutRows(rows, "not found", "modifiedDesc"), []);
});

test("saved metadata keeps legacy daily labels but formats newly saved intervals from the row", () => {
  assert.equal(formatSavedLayoutMetadata({ symbol: "BINANCE:BTCUSDT", timeframe: "D" }), "BTCUSDT, D");
  assert.equal(formatSavedLayoutMetadata({ symbol: "BINANCE:BTCUSDT", timeframe: "15m" }), "BTCUSDT, 15");
  assert.equal(formatSavedLayoutMetadata({ symbol: "BINANCE:BTCUSDT", timeframe: "1D" }), "BTCUSDT, 1D");
});
