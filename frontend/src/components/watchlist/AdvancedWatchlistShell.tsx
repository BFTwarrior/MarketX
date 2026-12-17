import { X } from "lucide-react";
import type { AdvancedWatchlistCopy, GroupTab } from "./advancedWatchlistModel";
import { AdvancedMainTabs } from "./AdvancedWatchlistTabs";
import { AdvancedWatchlistTable } from "./AdvancedWatchlistTable";

interface AdvancedWatchlistShellProps {
  copy: AdvancedWatchlistCopy;
  listName: string;
  groupTab: GroupTab;
  query: string;
  groups: [string, string[]][];
  rowCount: number;
  onGroupTabChange: (tab: GroupTab) => void;
  onQueryChange: (query: string) => void;
  onSelectSymbol?: (ticker: string) => void;
  onClose: () => void;
}

export function AdvancedWatchlistShell(props: AdvancedWatchlistShellProps) {
  const { copy, listName, onClose, ...tableProps } = props;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.advancedView}
      className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-terminal-panel text-ink"
    >
      <div className="flex shrink-0 items-start justify-between px-[100px] pt-8">
        <div>
          <button
            type="button"
            className="flex items-center gap-1 text-[32px] font-bold leading-none"
          >
            {listName}
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path fill="currentColor" d="M12 15.5 6 9.75l.75-.72L12 14.06l5.25-5.03.75.72z" />
            </svg>
          </button>
          <button type="button" className="mt-2 text-[14px] text-[#2962ff] hover:underline">
            {copy.advancedAddDescription}
          </button>
        </div>
        <button
          type="button"
          aria-label={copy.advancedView}
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-terminal-hover hover:text-ink"
        >
          <X size={20} />
        </button>
      </div>
      <AdvancedMainTabs copy={copy} />
      <AdvancedWatchlistTable copy={copy} {...tableProps} onClose={onClose} />
      <div className="h-16 shrink-0" />
    </div>
  );
}
