import { expect, it } from "vitest";
import type { WatchlistSection } from "@/store/watchlistStore";
import {
  buildWatchlistViewRows,
  getWatchlistGridTemplate,
  getNextWatchlistHeaderSort,
  matchesOpenListShortcut,
  WATCHLIST_ROW_HEIGHT,
  type WatchlistViewLabels,
} from "./watchlistView";

const savedSection: WatchlistSection = { id: "saved", title: "Saved", index: 1 };

const labels: WatchlistViewLabels = {
  unknown: "Unknown",
  assetClasses: {
    stock: "Stock",
    crypto: "Crypto",
  },
};

it("groups symbols by currency while preserving their projected order", () => {
  const rows = [
    { kind: "symbol" as const, ticker: "AAA", index: 0 },
    { kind: "symbol" as const, ticker: "BBB", index: 1 },
    { kind: "symbol" as const, ticker: "CCC", index: 2 },
  ];

  expect(
    buildWatchlistViewRows(
      rows,
      "currency",
      {
        AAA: { quote: "USD" },
        BBB: { quote: "EUR" },
        CCC: { quote: "USD" },
      },
      labels,
    ),
  ).toEqual([
    { kind: "group", groupKey: "currency:USD", title: "USD" },
    { kind: "symbol", ticker: "AAA", index: 0 },
    { kind: "symbol", ticker: "CCC", index: 2 },
    { kind: "group", groupKey: "currency:EUR", title: "EUR" },
    { kind: "symbol", ticker: "BBB", index: 1 },
  ]);
});

it("flattens saved sections only when grouping is disabled", () => {
  const rows = [
    { kind: "symbol" as const, ticker: "AAA", index: 0 },
    { kind: "section" as const, section: savedSection },
    { kind: "symbol" as const, ticker: "BBB", index: 1 },
  ];

  expect(buildWatchlistViewRows(rows, "none", {}, labels)).toEqual([
    { kind: "symbol", ticker: "AAA", index: 0 },
    { kind: "symbol", ticker: "BBB", index: 1 },
  ]);
  expect(buildWatchlistViewRows(rows, "custom", {}, labels)).toEqual(rows);
});

it("uses the measured 30px row and table-column geometry", () => {
  expect(WATCHLIST_ROW_HEIGHT).toBe(30);
  expect(getWatchlistGridTemplate(["last", "change", "changePct"])).toBe(
    "minmax(0, 1fr) 60px 55px 55px",
  );
  expect(getWatchlistGridTemplate(["volume", "last"])).toBe(
    "minmax(0, 1fr) 60px 60px",
  );
  expect(getWatchlistGridTemplate([])).toBe("minmax(0, 1fr)");
});

it("recognizes Shift+W while leaving editable fields alone", () => {
  const shortcut = {
    key: "w",
    shiftKey: true,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    target: document.body,
  } satisfies Parameters<typeof matchesOpenListShortcut>[0];
  const inputShortcut = { ...shortcut, target: document.createElement("input") };

  expect(matchesOpenListShortcut(shortcut)).toBe(true);
  expect(matchesOpenListShortcut(inputShortcut)).toBe(false);
  expect(matchesOpenListShortcut({ ...shortcut, ctrlKey: true })).toBe(false);
});


it("cycles a column from ascending to descending and then manual order", () => {
  expect(getNextWatchlistHeaderSort("price", "manual", "asc")).toBe("price");
  expect(getNextWatchlistHeaderSort("price", "price", "asc")).toBe("price");
  expect(getNextWatchlistHeaderSort("price", "price", "desc")).toBe("manual");
  expect(getNextWatchlistHeaderSort("symbol", "price", "desc")).toBe("symbol");
});
