import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;
const moduleLoader = Module as unknown as {
  _resolveFilename: ResolveFilename;
};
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

const watchlistModel = require("../../src/components/watchlist/watchlistModel") as typeof import("../../src/components/watchlist/watchlistModel");

test("fmtWatchlistVolume formats compact K/M/B buckets and guards non-positive inputs", () => {
  assert.equal(watchlistModel.fmtWatchlistVolume(undefined), "—");
  assert.equal(watchlistModel.fmtWatchlistVolume(0), "—");
  assert.equal(watchlistModel.fmtWatchlistVolume(Number.NaN), "—");
  assert.equal(watchlistModel.fmtWatchlistVolume(815.44), "815.44");
  assert.equal(watchlistModel.fmtWatchlistVolume(1640), "1.64K");
  assert.equal(watchlistModel.fmtWatchlistVolume(64_510_000), "64.51M");
  assert.equal(watchlistModel.fmtWatchlistVolume(1_310_000_000), "1.31B");
});

test("computeDayRangeProgress normalizes position inside [low, high] and rejects invalid bounds", () => {
  assert.equal(watchlistModel.computeDayRangeProgress(150, 100, 200), 0.5);
  assert.equal(watchlistModel.computeDayRangeProgress(90, 100, 200), 0);
  assert.equal(watchlistModel.computeDayRangeProgress(220, 100, 200), 1);
  assert.equal(watchlistModel.computeDayRangeProgress(100, 100, 100), null);
  assert.equal(watchlistModel.computeDayRangeProgress(undefined, 100, 200), null);
});

test("formatWatchlistTicker strips exchange prefixes cleanly for compact row display", () => {
  assert.equal(watchlistModel.formatWatchlistTicker("BINANCE:BTCUSDT"), "BTCUSDT");
  assert.equal(watchlistModel.formatWatchlistTicker("OANDA:XAUUSD"), "XAUUSD");
  assert.equal(watchlistModel.formatWatchlistTicker("AAPL"), "AAPL");
  assert.equal(watchlistModel.formatWatchlistTicker("BINANCE:"), "BINANCE:");
});
