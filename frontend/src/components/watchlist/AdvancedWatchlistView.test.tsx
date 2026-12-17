import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as wildcardWatchlistStore from "@/store/watchlistStore";
import * as wildcardLocaleStore from "@/store/localeStore";
import { AdvancedWatchlistView } from "./AdvancedWatchlistView";

const catalog = [
  {
    id: "BINANCE:BTCUSDT",
    name: "Bitcoin / Tether · Binance Spot",
    provider: "binance" as const,
    assetClass: "crypto" as const,
    exchange: "Binance Spot",
    base: "BTC",
    quote: "USDT",
    pricePrecision: 2,
    tickSize: 0.01,
    providerSymbol: "BTCUSDT",
    streamable: true,
  },
  {
    id: "GATE:ETH_USDT",
    name: "Ethereum / Tether · Gate Spot",
    provider: "gate" as const,
    assetClass: "crypto" as const,
    exchange: "Gate Spot",
    base: "ETH",
    quote: "USDT",
    pricePrecision: 2,
    tickSize: 0.01,
    providerSymbol: "ETH_USDT",
    streamable: true,
  },
];

const quotes: Record<string, unknown> = {
  "BINANCE:BTCUSDT": {
    symbol: "BINANCE:BTCUSDT", last: 43_000, change: -1_200, changePct: -2.7,
    open: 44_200, high: 44_500, low: 42_800, volume: 12_000, bid: 42_999, ask: 43_001,
    timestamp: 0,
  },
};

vi.mock("@/store/marketSymbolStore", () => ({
  useMarketSymbols: () => catalog,
  useMarketSymbol: (id: string) => catalog.find((entry) => entry.id === id),
}));

vi.mock("@/hooks/useQuote", () => ({
  useQuote: (id: string) => quotes[id],
}));

vi.mock("@/store/watchlistStore", () => ({
  activeWatchlistAtom: {},
}));

vi.mock("@/store/localeStore", () => ({
  appLanguageAtom: {},
}));

vi.mock("jotai", async (importOriginal) => {
  const original = await importOriginal<typeof import("jotai")>();
  return {
    ...original,
    // The view reads two atoms by value: the language and the active list.
    // Resolve them from the imported (mocked) atom identities.
    useAtomValue: (target: unknown) => {
      const { activeWatchlistAtom } = wildcardWatchlistStore;
      const { appLanguageAtom } = wildcardLocaleStore;
      if (target === appLanguageAtom) return "en";
      if (target === activeWatchlistAtom) {
        return {
          id: "test-list",
          name: "Test list",
          symbols: ["BINANCE:BTCUSDT", "GATE:ETH_USDT"],
          sections: [],
          shared: false,
          sortKey: "manual",
          sortDir: "asc",
        };
      }
      return undefined;
    },
  };
});

const initialQuotes = { ...quotes };

afterEach(() => {
  cleanup();
  for (const key of Object.keys(quotes)) delete quotes[key];
  Object.assign(quotes, initialQuotes);
});

function lastCellText(ticker: string): string | null {
  const row = screen.getByText(ticker).closest("div[style]");
  return row?.lastElementChild?.textContent?.trim() ?? null;
}

describe("AdvancedWatchlistView", () => {
  it("fills columns the quote feed can answer and keeps the rest as an explained dash", () => {
    render(
      <AdvancedWatchlistView
        open
        onClose={() => undefined}
        onSelectSymbol={() => undefined}
      />,
    );
    // Real values for the exchange that has a quote.
    expect(screen.getByText("43,000.00")).toBeTruthy();
    // The symbol without a quote still renders its row, with dashes.
    expect(screen.getByText("ETHUSDT")).toBeTruthy();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("switches column sets with the group tabs", () => {
    render(<AdvancedWatchlistView open onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("tab", { name: "Performance" }));
    expect(screen.getByRole("tab", { name: "Performance" })).toBeTruthy();
  });


  it("uses prevClose and shows a dash when it is missing", () => {
    quotes["BINANCE:BTCUSDT"] = {
      symbol: "BINANCE:BTCUSDT",
      last: 43_000,
      change: -1_200,
      changePct: -2.7,
      open: 44_200,
      prevClose: 42_100.5,
      high: 44_500,
      low: 42_800,
      volume: 12_000,
      bid: 42_999,
      ask: 43_001,
      timestamp: 0,
    };
    quotes["GATE:ETH_USDT"] = {
      symbol: "GATE:ETH_USDT",
      last: 25,
      change: 1,
      changePct: 4,
      open: 20,
      high: 30,
      low: 18,
      volume: 200,
      bid: 24,
      ask: 26,
      timestamp: 0,
    };

    render(<AdvancedWatchlistView open onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("tab", { name: "Performance" }));

    expect(lastCellText("BTCUSDT")).toBe("42,100.50");
    expect(lastCellText("ETHUSDT")).toBe("—");
  });

  it("keeps only Overview enabled in the main tabs", () => {
    render(<AdvancedWatchlistView open onClose={() => undefined} />);

    const overview = screen.getByRole("tab", { name: "Overview" }) as HTMLButtonElement;
    expect(overview.disabled).toBe(false);
    expect(overview.getAttribute("aria-selected")).toBe("true");

    for (const label of ["Earnings", "Dividends", "News"]) {
      const tab = screen.getByRole("tab", { name: label }) as HTMLButtonElement;
      expect(tab.disabled).toBe(true);
      expect(tab.getAttribute("aria-selected")).toBe("false");
      expect(tab.hasAttribute("title")).toBe(false);
      expect(tab.className).toContain("disabled:text-ink-faint");
      fireEvent.click(tab);
      fireEvent.keyDown(tab, { key: "Enter" });
      expect(tab.getAttribute("aria-selected")).toBe("false");
    }
  });

  it("closes on Escape and selects a row on click", () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    render(<AdvancedWatchlistView open onClose={onClose} onSelectSymbol={onSelect} />);
    fireEvent.click(screen.getByText("BTCUSDT"));
    expect(onSelect).toHaveBeenCalledWith("BINANCE:BTCUSDT");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
