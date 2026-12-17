import type { AdvancedWatchlistCopy, GroupTab } from "./advancedWatchlistModel";
import { GRID_TEMPLATE, columnHeaders } from "./advancedWatchlistModel";
import { AdvancedGroupTabs } from "./AdvancedWatchlistTabs";
import { AdvancedRow } from "./AdvancedWatchlistRow";

interface AdvancedWatchlistTableProps {
  copy: AdvancedWatchlistCopy;
  groupTab: GroupTab;
  query: string;
  groups: [string, string[]][];
  rowCount: number;
  onGroupTabChange: (tab: GroupTab) => void;
  onQueryChange: (query: string) => void;
  onSelectSymbol?: (ticker: string) => void;
  onClose: () => void;
}

function TableHeading({
  copy,
  count,
  groupTab,
}: {
  copy: AdvancedWatchlistCopy;
  count: number;
  groupTab: GroupTab;
}) {
  const headers = columnHeaders(groupTab, copy);
  return (
    <div
      className="mt-4 grid items-end gap-x-4 px-2 text-[14px] text-ink-faint"
      style={{ gridTemplateColumns: GRID_TEMPLATE }}
    >
      <span>
        {copy.advancedColumnSymbol}
        <span className="ml-1 block text-[12px]">
          {count} {copy.advancedSymbolsCount}
        </span>
      </span>
      {headers.map((label, index) => (
        <span key={index} className="text-right">
          {label}
        </span>
      ))}
    </div>
  );
}

function ExchangeGroup({
  exchange,
  tickers,
  groupTab,
  onSelect,
}: {
  exchange: string;
  tickers: string[];
  groupTab: GroupTab;
  onSelect: (ticker: string) => void;
}) {
  return (
    <div>
      <div className="flex h-10 items-center gap-2 border-b border-terminal-border text-[14px] font-bold">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path fill="currentColor" d="M8 10.5 3.5 6.25l.75-.72L8 9.06l3.75-3.53.75.72z" />
        </svg>
        {exchange}
      </div>
      {tickers.map((ticker) => (
        <AdvancedRow
          key={ticker}
          ticker={ticker}
          groupTab={groupTab}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

export function AdvancedWatchlistTable(props: AdvancedWatchlistTableProps) {
  const {
    copy,
    groupTab,
    query,
    groups,
    rowCount,
    onGroupTabChange,
    onQueryChange,
    onSelectSymbol,
    onClose,
  } = props;
  const selectSymbol = (ticker: string) => {
    onSelectSymbol?.(ticker);
    onClose();
  };
  return (
    <div className="px-[100px] pt-10">
      <h2 className="text-[28px] font-bold leading-none">{copy.advancedSymbols}</h2>
      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AdvancedGroupTabs
            copy={copy}
            groupTab={groupTab}
            onSelect={onGroupTabChange}
          />
        </div>
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={copy.advancedSearch}
          className="h-8 w-[230px] rounded border border-terminal-border bg-transparent px-2 text-[14px] outline-hidden placeholder:text-ink-faint"
        />
      </div>
      <TableHeading copy={copy} count={rowCount} groupTab={groupTab} />
      {groups.map(([exchange, tickers]) => (
        <ExchangeGroup
          key={exchange}
          exchange={exchange}
          tickers={tickers}
          groupTab={groupTab}
          onSelect={selectSymbol}
        />
      ))}
      {rowCount === 0 && (
        <div className="py-10 text-center text-[14px] text-ink-faint">
          {copy.advancedEmpty}
        </div>
      )}
    </div>
  );
}
