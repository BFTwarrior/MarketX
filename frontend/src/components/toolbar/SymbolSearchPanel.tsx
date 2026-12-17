import { Plus } from "lucide-react";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import { formatCleanSymbol } from "@/components/chart/exchangeDisplay";
import { formatWatchlistTicker } from "@/components/watchlist/watchlistModel";
import { translate } from "@/i18n/localization";
import type { AppLanguage } from "@/i18n/localization";
import type { MarketSymbol } from "@/types/marketData";
import type { PublicSpotQuery } from "./publicSpotQuery";

export interface SymbolSearchGroup {
  exchange: string;
  symbols: MarketSymbol[];
}

interface SymbolSearchPanelProps {
  groups: SymbolSearchGroup[];
  symbol: string;
  language: AppLanguage;
  canUseTyped: boolean;
  typedSpot: PublicSpotQuery | null;
  onSelect: (ticker: string) => void;
  onUseTyped: () => void;
}

function SearchSymbolGroup({
  group,
  symbol,
  onSelect,
}: {
  group: SymbolSearchGroup;
  symbol: string;
  onSelect: (ticker: string) => void;
}) {
  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-terminal-border bg-terminal-raised px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
        {group.exchange}
      </div>
      {group.symbols.map((item) => (
        <button
          key={item.id}
          onClick={() => onSelect(item.id)}
          className={
            "flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left transition-colors hover:bg-terminal-hover" +
            (item.id === symbol ? " bg-toolbar-active" : "")
          }
        >
          <ExchangeLogo provider={item.provider} exchange={item.exchange} size={15} />
          <span className="min-w-0 truncate text-sm font-semibold text-ink">
            {formatCleanSymbol(item.id, item.providerSymbol)}
          </span>
          <span className="ml-2 truncate text-xs text-ink-muted">{item.name}</span>
          <span className="ml-auto shrink-0 rounded-sm bg-terminal-hover px-1.5 py-0.5 text-xs uppercase text-ink-muted">
            {item.exchange}
          </span>
        </button>
      ))}
    </div>
  );
}

function TypedSpotButton({
  language,
  typedSpot,
  onUseTyped,
}: Pick<SymbolSearchPanelProps, "language" | "typedSpot" | "onUseTyped">) {
  if (!typedSpot) return null;
  return (
    <button
      type="button"
      data-testid="symbol-search-use-typed"
      onClick={onUseTyped}
      className="flex min-h-10 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-terminal-hover"
    >
      <Plus size={15} strokeWidth={1.6} className="shrink-0 text-ink-muted" />
      <span className="min-w-0 truncate text-sm font-semibold text-ink">
        {translate(language, "symbolSearch.useSymbol", {
          symbol: typedSpot.providerSymbol,
        })}
      </span>
      <span className="ml-auto shrink-0 rounded-sm bg-terminal-hover px-1.5 py-0.5 text-xs uppercase text-ink-muted">
        {typedSpot.label}
      </span>
    </button>
  );
}

export function SymbolSearchPanel(props: SymbolSearchPanelProps) {
  const { groups, symbol, canUseTyped, typedSpot, language, onSelect } = props;
  const hasNoMatches = groups.length === 0 && !canUseTyped;
  return (
    <div className="max-h-72 overflow-auto">
      {groups.map((group) => (
        <SearchSymbolGroup
          key={group.exchange}
          group={group}
          symbol={symbol}
          onSelect={onSelect}
        />
      ))}
      {canUseTyped && <TypedSpotButton {...props} />}
      {hasNoMatches && (
        <div className="px-3 py-4 text-center text-xs text-ink-faint">
          {translate(language, "symbolSearch.noMatches")}
        </div>
      )}
    </div>
  );
}
