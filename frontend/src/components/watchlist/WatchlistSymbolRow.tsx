"use client";

import { memo, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { SymbolLogo } from "@/components/watchlist/SymbolLogo";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { useQuote } from "@/hooks/useQuote";
import type { SymbolDropEdge } from "@/store/watchlistLayout";
import { cn } from "@/utils/cn";
import {
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
  priceParts,
} from "./watchlistModel";
import type { WatchlistColumnKey, WatchlistDisplayOptions } from "./watchlistView";

interface WatchRowProps {
  ticker: string;
  active: boolean;
  readOnly: boolean;
  onSelect: (ticker: string) => void;
  onRemove: (ticker: string) => void;
  onContextMenu: (event: React.MouseEvent, ticker: string) => void;
  dragging: boolean;
  columns: readonly WatchlistColumnKey[];
  gridTemplate: string;
  display: WatchlistDisplayOptions;
  dropEdge: SymbolDropEdge | null;
  index: number;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export const WatchRow = memo(function WatchRow({
  ticker,
  active,
  readOnly,
  onSelect,
  onRemove,
  onContextMenu,
  dragging,
  dropEdge,
  index,
  columns,
  gridTemplate,
  display,
  onPointerDown,
}: WatchRowProps) {
  const copy = WATCHLIST_COPY[useAtomValue(appLanguageAtom)];
  const quote = useQuote(ticker);
  const meta = useMarketSymbol(ticker);
  const precision = meta?.pricePrecision ?? 2;
  const pip = meta?.assetClass === "forex" || meta?.assetClass === "metal";
  const previousPrice = useRef<number | undefined>(undefined);
  const [flash, setFlash] = useState<{ dir: "up" | "down"; seq: number } | null>(null);

  useEffect(() => {
    const last = quote?.last;
    if (
      last !== undefined &&
      previousPrice.current !== undefined &&
      last !== previousPrice.current
    ) {
      const dir = last > previousPrice.current ? "up" : "down";
      setFlash((current) => ({ dir, seq: (current?.seq ?? 0) + 1 }));
    }
    previousPrice.current = last;
  }, [quote?.last]);

  const showTicker = display.symbol || !display.name || !meta?.name;
  const symbolName = display.name && meta?.name ? meta.name : null;

  return (
    <div
      onClick={() => onSelect(ticker)}
      onContextMenu={(event) => onContextMenu(event, ticker)}
      onPointerDown={onPointerDown}
      className={cn(
        "group relative grid h-[30px] cursor-pointer select-none items-center gap-x-1 px-2 transition-[background-color,opacity] duration-100 hover:bg-terminal-hover",
        active && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
        dragging && "opacity-45",
      )}
      style={{ gridTemplateColumns: gridTemplate }}
      data-watchlist-symbol={ticker}
      data-watchlist-symbol-index={index}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-3 right-3 z-20 h-[2px] rounded-full bg-brand shadow-[0_0_8px_rgb(var(--accent-rgb)/.4)] transition-opacity duration-75",
          dropEdge === "before" && "top-0 -translate-y-1/2 opacity-100",
          dropEdge === "after" && "bottom-0 translate-y-1/2 opacity-100",
          !dropEdge && "top-0 opacity-0",
        )}
      />
      <div className="flex min-w-0 items-center gap-1.5">
        {display.logo && <SymbolLogo id={ticker} size={18} />}
        <span
          className="flex min-w-0 items-center gap-1 truncate text-[14px] font-medium leading-none text-ink"
          title={[showTicker ? formatWatchlistTicker(ticker) : null, symbolName].filter(Boolean).join(" · ")}
        >
          {showTicker && <span className="truncate">{formatWatchlistTicker(ticker)}</span>}
          {symbolName && <span className="truncate text-[14px] text-ink-muted">{symbolName}</span>}
        </span>
      </div>

      {columns.map((column) => (
        <WatchlistDataCell
          key={column}
          column={column}
          quote={quote}
          precision={precision}
          pip={pip}
          flash={flash}
        />
      ))}

      {!readOnly && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove(ticker);
          }}
          data-watchlist-no-drag
          className="absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint group-hover:flex hover:bg-bear/10 hover:text-bear"
          style={{ background: "var(--hover)" }}
          title={copy.removeSymbol}
          aria-label={copy.removeTicker.replace("{name}", () => ticker)}
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
});

function WatchlistDataCell({
  column,
  quote,
  precision,
  pip,
  flash,
}: {
  column: WatchlistColumnKey;
  quote: ReturnType<typeof useQuote>;
  precision: number;
  pip: boolean;
  flash: { dir: "up" | "down"; seq: number } | null;
}) {
  const isUp = (quote?.change ?? 0) >= 0;
  const changeColor = quote ? (isUp ? "var(--bull)" : "var(--bear)") : "var(--text-faint)";

  if (column === "last") {
    const [body, superscriptDigit] = priceParts(quote?.last, precision, pip);
    return (
      <div className="mr-[-3px] text-right">
        <span
          key={flash?.seq ?? 0}
          className={cn(
            "tnum wl-last-price inline-flex items-baseline justify-end px-[3px] py-px text-[14px] leading-none text-ink",
            flash?.dir === "up" && "wl-flash-up",
            flash?.dir === "down" && "wl-flash-down",
          )}
        >
          {body}
          {superscriptDigit && <span className="wl-last-price__pip">{superscriptDigit}</span>}
        </span>
      </div>
    );
  }

  if (column === "change") {
    return (
      <div className="tnum truncate text-right text-[14px] leading-none" style={{ color: changeColor }}>
        {fmtChg(quote?.change, precision)}
      </div>
    );
  }

  if (column === "changePct") {
    return (
      <div className="tnum text-right text-[14px] leading-none" style={{ color: changeColor }}>
        {fmtChgPct(quote?.changePct)}
      </div>
    );
  }

  return (
    <div className="tnum truncate text-right text-[14px] leading-none text-ink">
      {fmtWatchlistVolume(quote?.volume)}
    </div>
  );
}
