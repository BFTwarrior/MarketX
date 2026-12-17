import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { translate, type AppLanguage } from "@/i18n/localization";
import type { MarketSymbol } from "@/types/marketData";
import { WatchlistSearchFilters } from "./WatchlistSearchFilters";
import { WatchlistSearchResultRow } from "./WatchlistSearchResultRow";
import type { CategoryCounts, CategoryKey } from "./watchlistSearchModel";

interface WatchlistSymbolSearchDialogProps {
  inputRef: RefObject<HTMLInputElement | null>;
  language: AppLanguage;
  query: string;
  category: CategoryKey;
  counts: CategoryCounts;
  results: MarketSymbol[];
  onQueryChange: (query: string) => void;
  onCategoryChange: (category: CategoryKey) => void;
  onClose: () => void;
  onAdd: (ticker: string) => void;
}

function SearchField({
  inputRef,
  language,
  query,
  onQueryChange,
}: Pick<WatchlistSymbolSearchDialogProps, "inputRef" | "language" | "query" | "onQueryChange">) {
  return (
    <div className="flex h-[60px] shrink-0 items-center gap-1 px-5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center text-ink-muted">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12.5 5a7.5 7.5 0 0 1 5.98 12.04l4.24 4.24-.7.7-4.25-4.23A7.5 7.5 0 1 1 12.5 5zm0 1a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z"
          />
        </svg>
      </span>
      <input
        ref={inputRef}
        autoFocus
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={translate(language, "watchlist.action.searchSymbol")}
        className="h-6 min-w-0 flex-1 bg-transparent text-[16px] font-normal leading-none text-ink outline-hidden placeholder:text-[#9c9c9c]"
      />
    </div>
  );
}

function SearchResults({
  language,
  results,
  onAdd,
}: Pick<WatchlistSymbolSearchDialogProps, "language" | "results" | "onAdd">) {
  if (results.length === 0) {
    return (
      <div className="px-5 py-6 text-center text-[13px] text-ink-faint">
        {translate(language, "watchlist.action.emptyAdd")}
      </div>
    );
  }
  return (
    <>
      {results.map((symbol) => (
        <WatchlistSearchResultRow
          key={symbol.id}
          symbol={symbol}
          language={language}
          onAdd={onAdd}
        />
      ))}
    </>
  );
}

export function WatchlistSymbolSearchDialog(
  props: WatchlistSymbolSearchDialogProps,
) {
  const { language, results, onClose, onAdd } = props;
  return createPortal(
    <div className="fixed inset-0 z-[120]" role="presentation" onPointerDown={onClose}>
      <div className="absolute inset-0 bg-black/25" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={translate(language, "watchlist.action.addSymbol")}
        data-chart-ui
        onPointerDown={(event) => event.stopPropagation()}
        className="absolute left-1/2 top-5 flex h-[680px] max-h-[calc(100vh-40px)] w-[840px] max-w-[calc(100vw-32px)] -translate-x-1/2 flex-col rounded-[20px] bg-terminal-panel text-ink shadow-popover"
      >
        <SearchField {...props} />
        <WatchlistSearchFilters
          language={language}
          category={props.category}
          counts={props.counts}
          onSelect={props.onCategoryChange}
        />
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto pb-4">
          <SearchResults language={language} results={results} onAdd={onAdd} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
