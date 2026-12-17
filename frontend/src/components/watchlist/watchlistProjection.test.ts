import { expect, it, vi } from "vitest";
import { createStore } from "jotai";
import { quotesAtom } from "@/store/marketDataStore";
import type { MarketQuote } from "@/types";
import type { WatchlistSection } from "@/store/watchlistStore";
import {
  buildVisibleWatchlistRows,
  createWatchlistSortQuotesAtom,
  getWatchlistRenderWindow,
  projectWatchlistDisplayRows,
} from "./watchlistProjection";

const quotes: Record<string, MarketQuote> = {
  AAA: { symbol: "AAA", last: 20, change: 1, changePct: 5, volume: 100, timestamp: 1 },
  BBB: { symbol: "BBB", last: 10, change: -1, changePct: -5, volume: 200, timestamp: 1 },
  CCC: { symbol: "CCC", last: 30, change: 2, changePct: 8, volume: 300, timestamp: 1 },
  DDD: { symbol: "DDD", last: 40, change: 3, changePct: 9, volume: 400, timestamp: 1 },
};

it("sorts symbols within each saved section boundary", () => {
  const sections: WatchlistSection[] = [
    { id: "core", title: "Core", index: 2 },
  ];

  const rows = projectWatchlistDisplayRows({
    symbols: ["BBB", "AAA", "DDD", "CCC"],
    sections,
    sortKey: "symbol",
    sortDir: "asc",
    quotes,
  });

  expect(rows).toEqual([
    { kind: "symbol", ticker: "AAA", index: 1 },
    { kind: "symbol", ticker: "BBB", index: 0 },
    { kind: "section", section: sections[0] },
    { kind: "symbol", ticker: "CCC", index: 3 },
    { kind: "symbol", ticker: "DDD", index: 2 },
  ]);
});

it("hides collapsed section symbols until the next section header", () => {
  const sections: WatchlistSection[] = [
    { id: "core", title: "Core", index: 1 },
    { id: "later", title: "Later", index: 3 },
  ];
  const rows = projectWatchlistDisplayRows({
    symbols: ["AAA", "BBB", "CCC", "DDD"],
    sections,
    sortKey: "manual",
    sortDir: "asc",
    quotes,
  });

  expect(buildVisibleWatchlistRows(rows, { core: true })).toEqual([
    { kind: "symbol", ticker: "AAA", index: 0 },
    { kind: "section", section: sections[0] },
    { kind: "section", section: sections[1] },
    { kind: "symbol", ticker: "DDD", index: 3 },
  ]);
});

it("keeps a heading anchored at index 0 and an empty trailing section", () => {
  const sections: WatchlistSection[] = [
    { id: "top", title: "Binance", index: 0 },
    { id: "empty", title: "Bybit", index: 2 },
  ];
  const rows = projectWatchlistDisplayRows({
    symbols: ["AAA", "BBB"],
    sections,
    sortKey: "manual",
    sortDir: "asc",
    quotes,
  });

  expect(rows).toEqual([
    { kind: "section", section: sections[0] },
    { kind: "symbol", ticker: "AAA", index: 0 },
    { kind: "symbol", ticker: "BBB", index: 1 },
    { kind: "section", section: sections[1] },
  ]);
});

it("returns the visible virtual window and matching spacer heights", () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    kind: "symbol" as const,
    ticker: `S${index}`,
    index,
  }));

  const window = getWatchlistRenderWindow(rows, 10, 68, 34, 2);

  expect(window.startIndex).toBe(8);
  expect(window.endIndex).toBe(14);
  expect(window.rows.map((row) => row.kind === "symbol" && row.ticker)).toEqual([
    "S8",
    "S9",
    "S10",
    "S11",
    "S12",
    "S13",
  ]);
  expect(window.topSpacerHeight).toBe(272);
  expect(window.bottomSpacerHeight).toBe(204);
});


it("keeps the last rows visible when the list shrinks after scrolling", () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({
    kind: "symbol" as const,
    ticker: `S${index}`,
    index,
  }));

  const window = getWatchlistRenderWindow(rows, 100, 60, 30, 2);

  expect(window.rows.map((row) => row.kind === "symbol" && row.ticker)).toEqual([
    "S1", "S2", "S3", "S4",
  ]);
  expect(window.topSpacerHeight).toBe(30);
  expect(window.bottomSpacerHeight).toBe(0);
});


it("sorts across saved sections when grouping is disabled", () => {
  const rows = projectWatchlistDisplayRows({
    symbols: ["BBB", "AAA"],
    sections: [{ id: "saved", title: "Saved", index: 1 }],
    groupBy: "none",
    sortKey: "symbol",
    sortDir: "asc",
    quotes: {},
  });

  expect(rows).toEqual([
    { kind: "symbol", ticker: "AAA", index: 1 },
    { kind: "symbol", ticker: "BBB", index: 0 },
  ]);
});


it("updates the quote snapshot used for sorting when a listed quote changes", () => {
  const store = createStore();
  const sortedQuotes = createWatchlistSortQuotesAtom(["AAA", "BBB"], "price");
  store.set(quotesAtom, { AAA: quotes.AAA, BBB: quotes.BBB });
  const listener = vi.fn();
  const unsubscribe = store.sub(sortedQuotes, listener);

  store.set(quotesAtom, { AAA: { ...quotes.AAA, last: 5 }, BBB: quotes.BBB });

  expect(listener).toHaveBeenCalled();
  expect(store.get(sortedQuotes).AAA?.last).toBe(5);
  unsubscribe();
});

it("sorts by the displayed volume rather than quote-currency turnover", () => {
  const rows = projectWatchlistDisplayRows({
    symbols: ["AAA", "BBB"], sections: [], sortKey: "volume", sortDir: "asc",
    quotes: {
      AAA: { ...quotes.AAA, volume: 100, quoteVolume24h: 9000 },
      BBB: { ...quotes.BBB, volume: 200, quoteVolume24h: 100 },
    },
  });
  expect(rows.map((row) => row.kind === "symbol" && row.ticker)).toEqual(["AAA", "BBB"]);
});

it.each(["price", "changeAbs", "change", "volume"] as const)(
  "resorts by %s when the quote changes",
  (sortKey) => {
    const store = createStore();
    const sortedQuotes = createWatchlistSortQuotesAtom(["AAA", "BBB"], sortKey);
    store.set(quotesAtom, { AAA: quotes.AAA, BBB: quotes.BBB });
    const project = () => projectWatchlistDisplayRows({
      symbols: ["AAA", "BBB"], sections: [], sortKey, sortDir: "asc",
      quotes: store.get(sortedQuotes),
    }).map((row) => row.kind === "symbol" && row.ticker);
    const before = project();
    store.set(quotesAtom, {
      AAA: { ...quotes.AAA, last: 5, change: -10, changePct: -10, volume: 500 },
      BBB: quotes.BBB,
    });
    expect(project()).toEqual([...before].reverse());
  },
);
