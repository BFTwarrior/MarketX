"use client";

import { Check, Trash2 } from "lucide-react";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import type { WatchlistList } from "@/store/watchlistStore";
import { cn } from "@/utils/cn";

export function WatchlistListMenuRow({ active, canRemove, list, displayName, removeLabel, onSelect, onRemove }: {
  active: boolean;
  canRemove: boolean;
  list: WatchlistList;
  displayName: string;
  removeLabel: string;
  onSelect: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group flex h-10 items-center rounded-md text-[13px] font-medium text-ink transition-colors hover:bg-terminal-hover">
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 px-3 text-left">
        {active ? <Check size={16} className="shrink-0 text-brand" /> : <span className="h-4 w-4 shrink-0" />}
        {list.provider && <ExchangeLogo provider={list.provider} size={18} />}
        <span className="truncate">{displayName}</span>
        <span className="ml-auto text-[13px] tabular-nums text-ink-faint">{list.symbols.length}</span>
      </button>
      <button
        type="button"
        disabled={!canRemove}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        className={cn(
          "mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm transition-colors",
          canRemove
            ? "text-ink-muted opacity-0 hover:bg-terminal-panel hover:text-bear group-hover:opacity-100 focus-visible:opacity-100"
            : "cursor-default text-ink-faint opacity-100",
          canRemove && active && "opacity-60",
        )}
        aria-label={removeLabel}
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

export function WatchlistMenuRow({ icon, label, onClick, disabled, children }: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn("flex h-8 w-full items-center gap-1.5 py-0 pl-2 pr-2 text-left text-[14px] font-normal text-ink transition-colors hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent")}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center text-current">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </button>
  );
}
