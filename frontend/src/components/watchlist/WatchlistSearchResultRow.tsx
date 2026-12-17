import type { MarketSymbol } from "@/types/marketData";
import { translate, type AppLanguage } from "@/i18n/localization";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import { SymbolLogo } from "./SymbolLogo";
import { formatWatchlistTicker } from "./watchlistModel";
import { assetBadge } from "./watchlistSearchCopy";

interface WatchlistSearchResultRowProps {
  symbol: MarketSymbol;
  language: AppLanguage;
  onAdd: (ticker: string) => void;
}

export function WatchlistSearchResultRow({
  symbol,
  language,
  onAdd,
}: WatchlistSearchResultRowProps) {
  const addLabel = translate(language, "watchlist.action.addSymbol");
  return (
    <div className="group flex h-14 w-full items-center gap-2 px-5 hover:bg-terminal-hover">
      <button
        type="button"
        onClick={() => onAdd(symbol.id)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <SymbolLogo id={symbol.id} size={36} />
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="flex h-[23px] items-center text-[16px] leading-none text-[#2962ff]">
            {formatWatchlistTicker(symbol.id)}
          </span>
          <span className="flex h-[17px] items-center gap-1 text-[13px] text-[#464646] dark:text-ink-muted">
            <span className="truncate">{symbol.name}</span>
            <span className="shrink-0 rounded-[3px] bg-[#636363]/15 px-1 text-[8px] font-bold uppercase leading-3">
              {assetBadge(symbol.assetClass, language)}
            </span>
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-2">
        <span className="max-w-[120px] truncate text-[13px] text-[#464646] dark:text-ink-muted">
          {symbol.exchange}
        </span>
        <ExchangeLogo provider={symbol.provider} size={24} />
        <button
          type="button"
          aria-label={addLabel}
          onClick={() => onAdd(symbol.id)}
          className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-terminal-hover"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              fill="currentColor"
              d="M14.5 13.5H23v1h-8.5V23h-1v-8.5H5v-1h8.5V5h1z"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
