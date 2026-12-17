import assert from "node:assert/strict";
import { test } from "vitest";
import {
  countCategories,
  filterSearchResults,
  type SearchableWatchlistSymbol,
} from "./watchlistSearchModel";

const symbols: SearchableWatchlistSymbol[] = [
  { id: "BINANCE:BTCUSDT", name: "Bitcoin", exchange: "Binance", assetClass: "crypto" },
  { id: "EURUSD", name: "Euro / US Dollar", exchange: "MT5", assetClass: "forex" },
  { id: "XAUUSD", name: "Gold", exchange: "OANDA", assetClass: "metal" },
];

test("counts metal as a commodity category and filters by exchange and class", () => {
  assert.deepEqual(countCategories(symbols), {
    all: 3,
    stocks: 0,
    forex: 1,
    crypto: 1,
    indices: 0,
    commodities: 1,
  });
  assert.deepEqual(
    filterSearchResults(symbols, "commodities", "oanda").map((item) => item.id),
    ["XAUUSD"],
  );
  assert.deepEqual(filterSearchResults(symbols, "crypto", "euro"), []);
});

test("limits the matching list to the first two hundred catalog entries", () => {
  const catalog = Array.from({ length: 205 }, (_, index) => ({
    id: `PAIR${index}`,
    name: "Matching symbol",
    exchange: "Example",
    assetClass: "stock",
  }));
  assert.equal(filterSearchResults(catalog, "all", "matching").length, 200);
});
