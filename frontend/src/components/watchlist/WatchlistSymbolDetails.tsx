"use client";

import { ChevronDown } from "lucide-react";
import { useQuote } from "@/hooks/useQuote";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { translate, type AppLanguage } from "@/i18n/localization";
import type { MarketSessionStatus } from "@/types";
import { cn } from "@/utils/cn";
import { fmtPrice } from "@/utils/format";
import { SymbolLogo } from "./SymbolLogo";
import { WATCHLIST_COPY, WATCHLIST_DETAILS_TOGGLE_LABELS } from "./watchlistDetailsCopy";
import {
  computeDayRangeProgress,
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
  priceParts,
} from "./watchlistModel";

interface WatchlistSymbolDetailsProps {
  ticker: string;
  language: AppLanguage;
  sessionStatus?: MarketSessionStatus;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenIndicators?: () => void;
}

export function WatchlistSymbolDetails({
  ticker,
  language,
  sessionStatus,
  collapsed,
  onToggleCollapsed,
  onOpenIndicators,
}: WatchlistSymbolDetailsProps) {
  const quote = useQuote(ticker);
  const meta = useMarketSymbol(ticker);
  const precision = meta?.pricePrecision ?? 2;
  const pip = meta?.assetClass === "forex" || meta?.assetClass === "metal";
  const [priceBody, superscriptDigit] = priceParts(quote?.last, precision, pip);
  const isUp = (quote?.change ?? 0) >= 0;
  const changeColor = quote ? (isUp ? "var(--bull)" : "var(--bear)") : "var(--text-faint)";
  const rangeProgress = computeDayRangeProgress(quote?.last, quote?.low, quote?.high);
  return (
    <div
      data-watchlist-symbol-details={ticker}
      className="shrink-0 border-t border-terminal-border bg-terminal-panel px-4 py-2.5"
    >
      <DetailsHeader
        ticker={ticker}
        language={language}
        collapsed={collapsed}
        onOpenIndicators={onOpenIndicators}
        onToggleCollapsed={onToggleCollapsed}
      />

      {!collapsed && (
        <div className="mt-2 space-y-2">
          <MarketInfo meta={meta} ticker={ticker} language={language} sessionStatus={sessionStatus} />

          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="tnum inline-flex items-baseline text-[22px] font-semibold leading-none text-ink">
              {priceBody}
              {superscriptDigit && <span className="wl-last-price__pip">{superscriptDigit}</span>}
              {meta?.quote && (
                <span className="ml-1 text-xs font-normal text-ink-muted">{meta.quote}</span>
              )}
            </span>
            <span className="tnum text-[12px] font-medium" style={{ color: changeColor }}>
              {fmtChg(quote?.change, precision)} ({fmtChgPct(quote?.changePct)})
            </span>
          </div>

          {quote?.low !== undefined && quote?.high !== undefined && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-ink-faint">
                <span className="tnum">{fmtPrice(quote.low, precision)}</span>
                <span>{translate(language, "watchlist.details.dayRange")}</span>
                <span className="tnum">{fmtPrice(quote.high, precision)}</span>
              </div>
              <div className="relative h-1 w-full overflow-hidden rounded-full bg-terminal-border">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${Math.round((rangeProgress ?? 0.5) * 100)}%` }}
                />
              </div>
            </div>
          )}

          <QuoteFields quote={quote} precision={precision} language={language} />
        </div>
      )}
    </div>
  );
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-1">
      <span className="text-ink-faint">{label}</span>
      <span className="tnum text-ink">{value}</span>
    </div>
  );
}

function getAssetClassLabel(language: AppLanguage, assetClass: NonNullable<ReturnType<typeof getMarketSymbol>>["assetClass"]): string {
  const copy = WATCHLIST_COPY[language];
  const labels = {
    crypto: copy.assetCrypto,
    forex: copy.assetForex,
    metal: copy.assetMetal,
    index: copy.assetIndex,
    stock: copy.assetStock,
    commodity: copy.assetCommodity,
  };
  return labels[assetClass];
}

function DetailsHeader({
  ticker, language, collapsed, onToggleCollapsed, onOpenIndicators,
}: WatchlistSymbolDetailsProps) {
  const copy = WATCHLIST_COPY[language];
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <SymbolLogo id={ticker} size={22} />
        <span className="truncate text-[14px] font-semibold text-ink">
          {formatWatchlistTicker(ticker)}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={copy.indicator}
          title={onOpenIndicators ? copy.indicator : undefined}
          disabled={!onOpenIndicators}
          onClick={onOpenIndicators}
          className="flex h-7 w-7 items-center justify-center rounded-sm text-ink-muted enabled:hover:bg-terminal-hover enabled:hover:text-ink disabled:cursor-default disabled:text-ink-faint"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M7 6h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM5 7c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7Zm12-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm-2 1c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V7Zm-4 9H7a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1Zm-4-1a2 2 0 0 0-2 2v4c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2H7Zm10 1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Zm-2 1c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4Z"
            />
          </svg>
        </button>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={WATCHLIST_DETAILS_TOGGLE_LABELS[language][collapsed ? "expand" : "collapse"]}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-ink-muted hover:bg-terminal-hover hover:text-ink"
        >
          <ChevronDown
            size={14}
            className={cn("tv-chevron-spring", !collapsed && "rotate-180")}
          />
        </button>
      </div>
    </div>
  );
}

function QuoteFields({ quote, precision, language }: {
  quote: ReturnType<typeof useQuote>;
  precision: number;
  language: AppLanguage;
}) {
  const copy = WATCHLIST_COPY[language];
  return (
    (quote?.open !== undefined ||
      quote?.prevClose !== undefined ||
      (quote?.volume !== undefined && quote.volume > 0) ||
      (quote?.volume30d !== undefined && quote.volume30d > 0) ||
      (quote?.bid !== undefined && quote?.ask !== undefined)) && (
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-terminal-border/70 pt-2 text-xs">
        {quote?.open !== undefined && Number.isFinite(quote.open) && (
          <DetailValue
            label={translate(language, "watchlist.details.openPrice")}
            value={fmtPrice(quote.open, precision)}
          />
        )}
        {quote?.prevClose !== undefined && Number.isFinite(quote.prevClose) && (
          <DetailValue
            label={translate(language, "watchlist.details.prevClose")}
            value={fmtPrice(quote.prevClose, precision)}
          />
        )}
        {quote?.volume !== undefined && Number.isFinite(quote.volume) && quote.volume > 0 && (
          <DetailValue
            label={translate(language, "watchlist.details.volume")}
            value={fmtWatchlistVolume(quote.volume)}
          />
        )}
        {quote?.volume30d !== undefined &&
          Number.isFinite(quote.volume30d) &&
          quote.volume30d > 0 && (
            <DetailValue
              label={copy.volume30dTurnover}
              value={fmtWatchlistVolume(quote.volume30d)}
            />
          )}
        {quote?.bid !== undefined &&
          quote?.ask !== undefined &&
          Number.isFinite(quote.bid) &&
          Number.isFinite(quote.ask) && (
            <DetailValue
              label={translate(language, "watchlist.details.bidAsk")}
              value={`${fmtPrice(quote.bid, precision)} / ${fmtPrice(quote.ask, precision)}`}
            />
          )}
      </div>
    )
  );
}

function MarketInfo({ meta, ticker, language, sessionStatus }: {
  meta: ReturnType<typeof useMarketSymbol>;
  ticker: string;
  language: AppLanguage;
  sessionStatus?: MarketSessionStatus;
}) {
  const copy = WATCHLIST_COPY[language];
  const marketState =
    sessionStatus?.state === "open" || sessionStatus?.state === "closed"
      ? sessionStatus.state
      : meta?.provider === "binance"
        ? "open"
        : undefined;
  const assetType = meta?.assetClass
    ? getAssetClassLabel(language, meta.assetClass)
    : undefined;
  const name = meta?.name ?? ticker;
  const exchange = meta?.exchange;
  const marketName = exchange && !name.split(" · ").includes(exchange)
    ? `${name} · ${exchange}`
    : name;

  return (
    <>
      {(marketName || marketState) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate text-ink-muted">{marketName}</span>
          {marketState && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink-muted">
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  marketState === "open" ? "bg-[#089981]" : "bg-ink-faint",
                )}
              />
              {translate(
                language,
                marketState === "open" ? "watchlist.details.open" : "watchlist.details.closed",
              )}
            </span>
          )}
        </div>
      )}

      {assetType && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-ink-faint">{copy.assetType}</span>
          <span className="truncate text-ink-muted">{assetType}</span>
        </div>
      )}
    </>
  );
}
