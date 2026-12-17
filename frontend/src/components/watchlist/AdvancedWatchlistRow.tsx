import type { ReactNode } from "react";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { usePreviousClose } from "./usePreviousClose";
import { useQuote } from "@/hooks/useQuote";
import { fmtPrice } from "@/utils/format";
import { SymbolLogo } from "./SymbolLogo";
import {
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
  priceParts,
} from "./watchlistModel";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { GRID_TEMPLATE, type GroupTab } from "./advancedWatchlistModel";

interface AdvancedRowProps {
  ticker: string;
  groupTab: GroupTab;
  onSelect?: (ticker: string) => void;
}

type Quote = ReturnType<typeof useQuote>;
type FillCell = (text: string | null, color?: string) => ReactNode;

function renderPrice(quote: Quote, precision: number, pip: boolean) {
  if (!quote) return null;
  const [body, superscript] = priceParts(quote.last, precision, pip);
  return (
    <span className="tnum text-right">
      {body}
      {superscript && <span className="wl-last-price__pip">{superscript}</span>}
    </span>
  );
}

function renderOptionalPair(
  left: number | null | undefined,
  right: number | null | undefined,
  precision: number,
  fill: FillCell,
) {
  if (left == null || right == null) return fill(null);
  return fill(`${fmtPrice(left, precision)} / ${fmtPrice(right, precision)}`);
}

function renderRange(
  quote: Quote,
  precision: number,
  fill: FillCell,
) {
  if (quote?.low == null || quote?.high == null) return fill(null);
  return fill(
    `${fmtPrice(quote.low, precision)} – ${fmtPrice(quote.high, precision)}`,
  );
}

function renderOpenHighLow(quote: Quote, precision: number, fill: FillCell) {
  if (quote?.open == null || quote?.high == null || quote?.low == null) {
    return fill(null);
  }
  return fill(
    [quote.open, quote.high, quote.low]
      .map((value) => fmtPrice(value, precision))
      .join(" / "),
  );
}

function cellsFor(
  quote: Quote,
  precision: number,
  pip: boolean,
  groupTab: GroupTab,
  previous: number | undefined,
  fill: FillCell,
) {
  const last = renderPrice(quote, precision, pip) ?? fill(null);
  const up = (quote?.change ?? 0) >= 0;
  const color = quote
    ? up
      ? "var(--bull)"
      : "var(--bear)"
    : "var(--text-faint)";
  const percent = fill(quote ? fmtChgPct(quote.changePct) : null, color);
  const change = fill(quote ? fmtChg(quote.change, precision) : null, color);
  const volume = fill(quote ? fmtWatchlistVolume(quote.volume) : null);
  const range = renderRange(quote, precision, fill);
  const openHighLow = renderOpenHighLow(quote, precision, fill);
  const bidAsk = renderOptionalPair(quote?.bid, quote?.ask, precision, fill);
  const prevClose = previous
    ? fill(fmtPrice(previous, precision))
    : fill(null);

  switch (groupTab) {
    case "price":
      return [last, percent, change, volume, fill(null)];
    case "financials":
      return [last, percent, volume, fill(null), bidAsk];
    case "performance":
      return [change, percent, range, openHighLow, prevClose];
    case "risk":
      return [fill(null), range, openHighLow, volume, bidAsk];
    case "technicals":
      return [fill(null), fill(null), last, change, percent];
  }
}

export function AdvancedRow({ ticker, groupTab, onSelect }: AdvancedRowProps) {
  const quote = useQuote(ticker);
  const meta = useMarketSymbol(ticker);
  const copy = WATCHLIST_COPY[useAtomValue(appLanguageAtom)];
  const precision = meta?.pricePrecision ?? 2;
  const pip = meta?.assetClass === "forex" || meta?.assetClass === "metal";
  const fill: FillCell = (text, color) =>
    text !== null ? (
      <span className="tnum text-right" style={{ color }}>
        {text}
      </span>
    ) : (
      <span
        className="tnum text-right text-ink-faint"
        title={copy.advancedPlaceholderHint}
      >
        —
      </span>
    );
  const { row, previous } = usePreviousClose(meta, quote?.prevClose, groupTab === "performance");
  const cells = cellsFor(quote, precision, pip, groupTab, previous, fill);

  return (
    <div
      ref={row}
      onClick={() => onSelect?.(ticker)}
      className="grid h-10 cursor-pointer items-center gap-x-4 border-b border-terminal-border/60 px-2 text-[14px] hover:bg-terminal-hover"
      style={{ gridTemplateColumns: GRID_TEMPLATE }}
    >
      <span className="flex min-w-0 items-center gap-2">
        <SymbolLogo id={ticker} size={20} />
        <span className="shrink-0 text-[12px] font-semibold">
          {formatWatchlistTicker(ticker)}
        </span>
        {meta?.name && (
          <span className="truncate text-ink-muted">{meta.name}</span>
        )}
      </span>
      {cells.map((cell, index) => (
        <span key={index} className="contents">
          {cell}
        </span>
      ))}
    </div>
  );
}
