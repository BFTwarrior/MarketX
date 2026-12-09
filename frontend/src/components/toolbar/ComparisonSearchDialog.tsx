"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import {
  useAddComparisonSymbol,
  useComparisonSymbols,
  useRemoveComparisonSymbol,
  type ComparisonSymbol,
} from "@/store/comparisonStore";
import { useI18n } from "@/hooks/useI18n";
import { formatCleanSymbol } from "@/components/chart/exchangeDisplay";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import type { MarketProvider, MarketSymbol } from "@/types";

const RECENT_COMPARISON_TICKERS = [
  { providerSymbol: "SPX", name: "S&P 500", exchange: "SP" },
  { providerSymbol: "NDQ", name: "US 100 Index", exchange: "TVC" },
  { providerSymbol: "DJI", name: "Dow Jones Industrial Average", exchange: "DJ" },
  { providerSymbol: "NI225", name: "Japan 225 Index", exchange: "TVC" },
  { providerSymbol: "DEU40", name: "GERMAN STOCK INDEX (DAX)", exchange: "XETR" },
  { providerSymbol: "UKX", name: "UK 100 INDEX", exchange: "FTSE" },
];
const TICKER_QUERY = /^[A-Z0-9]{3,20}$/;

function recentComparisonSymbols(): MarketSymbol[] {
  return RECENT_COMPARISON_TICKERS.map(({ providerSymbol, name, exchange }) => ({
    id: `INDEX:${providerSymbol}`,
    name,
    provider: "mock" as MarketProvider,
    assetClass: "index",
    exchange,
    pricePrecision: 2,
    tickSize: 0.01,
    providerSymbol,
    streamable: false,
  }));
}

export function ComparisonSearchDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const catalog = useMarketSymbols();
  const comparisons = useComparisonSymbols();
  const addComparison = useAddComparisonSymbol();
  const removeComparison = useRemoveComparisonSymbol();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const candidates = useMemo(() => {
    const recent = RECENT_COMPARISON_TICKERS.flatMap(({ providerSymbol }) => {
      const match = catalog.find(
        (item) =>
          (item.providerSymbol ?? item.id).toUpperCase() === providerSymbol,
      );
      return match ? [match] : [];
    });
    const recentSymbols: MarketSymbol[] = recent.length > 0
      ? recent
      : recentComparisonSymbols();
    const needle = query.trim().toLowerCase();
    if (!needle) return recentSymbols;
    const matches = catalog
      .filter(
        (item) =>
          item.id.toLowerCase().includes(needle) ||
          item.name.toLowerCase().includes(needle),
      );
    const ticker = query
      .trim()
      .toUpperCase()
      .replace(/^BINANCE:/, "");
    const binanceCandidate: MarketSymbol = {
      id: `BINANCE:${ticker}`,
      name: `${ticker} · Binance Spot`,
      provider: "binance",
      assetClass: "crypto",
      exchange: "Binance Spot",
      pricePrecision: 2,
      tickSize: 0.01,
      providerSymbol: ticker,
      streamable: true,
    };
    return TICKER_QUERY.test(ticker) &&
      !matches.some(
        (item) =>
          (item.providerSymbol ?? item.id).toUpperCase() === ticker,
      )
      ? [
          binanceCandidate,
          ...matches.filter(
            (item) => item.id.toUpperCase() !== binanceCandidate.id,
          ),
        ].slice(0, 12)
      : matches;
  }, [catalog, query]);

  if (!open) return null;

  return (
    <div
      data-chart-ui
      data-comparison-dialog-scrim
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/15 p-4 dark:bg-terminal-scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <section
        role="dialog"
        data-tv-comparison-dialog
        aria-modal="true"
        aria-label={t("comparison.title")}
        className="comparison-search-dialog flex h-[min(565px,calc(100vh-48px))] w-[min(840px,calc(100vw-32px))] flex-col overflow-hidden rounded-[20px] border border-black/5 bg-white/90 text-[#131722] shadow-[0_3px_9px_rgb(235_235_235)] backdrop-blur-[1px] dark:border-terminal-border-strong dark:bg-terminal-raised dark:text-ink dark:shadow-floating"
      >
        <ComparisonSearchHeader
          query={query}
          placeholder={t("comparison.placeholder")}
          closeLabel={t("comparison.close")}
          onQueryChange={setQuery}
          onClose={onClose}
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          {comparisons.length > 0 && !query && (
            <SelectedComparisons
              comparisons={comparisons}
              label={t("comparison.selected")}
              removeLabel={t("comparison.remove")}
              onRemove={removeComparison}
            />
          )}
          <div className="pb-1 text-[12px] text-[#787b86] dark:text-ink-muted">
            {query ? t("comparison.matches") : t("comparison.recent")}
          </div>
          {candidates.map((item) => (
            <ComparisonResultRow
              key={item.id}
              item={item}
              selected={comparisons.some(
                (entry) => entry.symbol.toUpperCase() === item.id.toUpperCase(),
              )}
              addedLabel={t("comparison.added")}
              onSelect={() => {
                addComparison(item.id);
                setQuery("");
                onClose();
              }}
            />
          ))}
          {candidates.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#787b86] dark:text-ink-muted">
              {t("comparison.noMatches")}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ComparisonSearchHeader({
  query,
  placeholder,
  closeLabel,
  onQueryChange,
  onClose,
}: {
  query: string;
  placeholder: string;
  closeLabel: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex h-[60px] shrink-0 items-center gap-3 px-6">
      <Search size={20} strokeWidth={1.4} className="shrink-0" />
      <input
        autoFocus
        data-symbol-search-input
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 min-w-0 flex-1 border-0 bg-transparent text-[18px] font-normal outline-none placeholder:text-[#787b86] dark:placeholder:text-ink-muted"
      />
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="flex size-8 items-center justify-center rounded-full text-[#787b86] hover:bg-black/5 hover:text-[#131722] dark:text-ink-muted dark:hover:bg-terminal-hover dark:hover:text-ink"
      >
        <X size={18} strokeWidth={1.5} />
      </button>
    </div>
  );
}

function SelectedComparisons({
  comparisons,
  label,
  removeLabel,
  onRemove,
}: {
  comparisons: ComparisonSymbol[];
  label: string;
  removeLabel: string;
  onRemove: (symbol: string) => void;
}) {
  return (
    <div className="pb-3">
      <div className="mb-1 text-[12px] text-[#787b86] dark:text-ink-muted">{label}</div>
      {comparisons.map((entry) => (
        <button
          key={entry.symbol}
          type="button"
          onClick={() => onRemove(entry.symbol)}
          className="flex h-12 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-black/5 dark:hover:bg-terminal-hover"
        >
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: entry.color }}
          />
          <span className="min-w-0 flex-1 truncate text-[14px]">
            {formatCleanSymbol(entry.symbol)}
          </span>
          <span className="text-[12px] text-[#787b86] dark:text-ink-muted">{removeLabel}</span>
        </button>
      ))}
    </div>
  );
}

function ComparisonResultRow({
  item,
  selected,
  addedLabel,
  onSelect,
}: {
  item: MarketSymbol;
  selected: boolean;
  addedLabel: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="flex h-[60px] w-full items-center gap-3 rounded-md px-2 text-left hover:bg-black/5 dark:hover:bg-terminal-hover"
    >
      <ExchangeLogo
        provider={item.provider}
        exchange={item.exchange}
        size={28}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14px] leading-5">
          {formatCleanSymbol(item.id, item.providerSymbol)}
        </span>
        <span className="truncate text-[12px] leading-4 text-[#787b86] dark:text-ink-muted">
          {item.name}
        </span>
      </span>
      <span className="rounded-sm bg-black/5 px-1.5 py-0.5 text-xs uppercase text-[#787b86] dark:bg-terminal-hover dark:text-ink-muted">
        {item.exchange}
      </span>
      {selected && (
        <span className="text-[12px] text-[#2962ff] dark:text-brand">{addedLabel}</span>
      )}
    </button>
  );
}
