"use client";

import { ChevronDown } from "lucide-react";
import type { SortKey } from "@/store/watchlistStore";
import { cn } from "@/utils/cn";

export function HeaderCell({ label, k, sortKey, sortDir, onSort, right }: {
  label: string;
  k: SortKey;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  onSort: (k: SortKey) => void;
  right?: boolean;
}) {
  const active = sortKey === k;
  return (
    <button
      onClick={() => onSort(k)}
      className={cn(
        "flex items-center gap-px text-[14px] text-ink-faint transition-colors hover:text-ink",
        right && "justify-end",
        active && "text-ink-muted",
      )}
    >
      {label}
      {active && (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true" className={sortDir === "desc" ? "rotate-180" : undefined}>
          <path d="M8.5 3.84l.34.28 4 3.5-.66.76L9.01 5.6V14H8V5.6L4.84 8.38l-.66-.76 4-3.5.33-.28z" />
        </svg>
      )}
    </button>
  );
}

export function WatchlistGroupRow({ groupKey, label, collapsed, onToggle }: {
  groupKey: string;
  label: string;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-watchlist-group-key={groupKey}
      aria-expanded={!collapsed}
      onClick={onToggle}
      className="flex h-[30px] w-full items-center gap-1.5 px-4 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-muted transition-colors hover:bg-terminal-hover"
    >
      <ChevronDown size={13} className={cn("shrink-0 tv-chevron-spring", collapsed && "-rotate-90")} />
      <span className="truncate">{label}</span>
    </button>
  );
}
