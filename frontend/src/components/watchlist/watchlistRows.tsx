"use client";

import {
  memo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { Dropdown } from "@/components/ui/Dropdown";
import { SymbolLogo } from "@/components/watchlist/SymbolLogo";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import { translate, type AppLanguage } from "@/i18n/localization";
import { useMarketSymbol, useMarketSymbols } from "@/store/marketSymbolStore";
import { useQuote } from "@/hooks/useQuote";
import {
  getWatchlistDisplayName,
  type SortKey,
  type WatchlistList,
  type WatchlistSection,
} from "@/store/watchlistStore";
import type { SymbolDropEdge } from "@/store/watchlistLayout";
import { cn } from "@/utils/cn";
import {
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
  priceParts,
  type SectionDropEdge,
} from "./watchlistModel";
import type { WatchlistColumnKey, WatchlistDisplayOptions } from "./watchlistView";





/**
 * The list-menu row, generic menu row, sortable header, section and group
 * headings, symbol rows, and add-symbol box.
 *
 * Extracted from `Watchlist.tsx`. Every one of these is a controlled component —
 * data in through props, changes out through callbacks — so the list keeps all
 * of its state and these only render it. `AddSymbol` owns nothing but its own
 * search box query.
 *
 * Rule for future work: props in, markup out. No atom reads here; if a row needs
 * new data, pass it down rather than reaching for the store.
 */

export function WatchlistListMenuRow({
  active,
  canRemove,
  list,
  displayName,
  removeLabel,
  onSelect,
  onRemove,
}: {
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
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2 px-3 text-left"
      >
        {active ? (
          <Check size={16} className="shrink-0 text-brand" />
        ) : (
          <span className="h-4 w-4 shrink-0" />
        )}
        {list.provider && <ExchangeLogo provider={list.provider} size={18} />}
        <span className="truncate">{displayName}</span>
        <span className="ml-auto text-[13px] tabular-nums text-ink-faint">
          {list.symbols.length}
        </span>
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

export function WatchlistMenuRow({
  icon,
  label,
  onClick,
  disabled,
  children,
}: {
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
      className={cn(
        "flex h-8 w-full items-center gap-2.5 px-3 text-left text-[14px] font-normal text-ink transition-colors hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent",
      )}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-current">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </button>
  );
}

export function HeaderCell({
  label,
  k,
  sortKey,
  sortDir,
  onSort,
  right,
}: {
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
      {active &&
        (sortDir === "asc" ? (
          <ChevronUp size={11} />
        ) : (
          <ChevronDown size={11} />
        ))}
    </button>
  );
}

export function SectionRow({
  section,
  collapsed,
  editing,
  draft,
  dragging,
  dropPlacement,
  onToggle,
  onDraftChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
  shouldSkipBlur,
  onRemove,
  onPointerDown,
  consumeSuppressedClick,
}: {
  section: WatchlistSection;
  collapsed: boolean;
  editing: boolean;
  draft: string;
  dragging: boolean;
  dropPlacement: SectionDropEdge | "inside" | null;
  onToggle: () => void;
  onDraftChange: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  shouldSkipBlur: () => boolean;
  onRemove: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  consumeSuppressedClick: () => boolean;
}) {
  const copy = WATCHLIST_COPY[useAtomValue(appLanguageAtom)];
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [editing]);

  return (
    <div
      onPointerDown={onPointerDown}
      className={cn(
        "group relative flex h-[30px] w-full cursor-grab select-none items-center gap-1.5 px-4 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-muted transition-colors duration-100 hover:bg-terminal-hover active:cursor-grabbing",
        dropPlacement && "bg-toolbar-active",
        dragging && "opacity-45",
      )}
      data-watchlist-section-id={section.id}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-3 right-3 z-20 h-[2px] rounded-full bg-brand shadow-accent transition-opacity duration-75",
          dropPlacement === "before" && "top-0 -translate-y-1/2 opacity-100",
          (dropPlacement === "after" || dropPlacement === "inside") &&
            "-bottom-px opacity-100",
          !dropPlacement && "-bottom-px opacity-0",
        )}
      />
      <button
        type="button"
        onClick={() => {
          if (consumeSuppressedClick()) return;
          onToggle();
        }}
        data-watchlist-no-drag
        className="flex h-full shrink-0 items-center justify-center"
        aria-label={collapsed ? copy.expandSection : copy.collapseSection}
      >
        <ChevronDown
          size={13}
          className={cn(
            "shrink-0 text-ink-muted tv-chevron-spring",
            collapsed && "-rotate-90",
          )}
        />
      </button>
      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          data-watchlist-no-drag
          onBlur={() => {
            if (shouldSkipBlur()) return;
            onCommitRename();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommitRename();
            if (e.key === "Escape") onCancelRename();
          }}
          className="h-6 min-w-0 flex-1 rounded-md border border-brand bg-terminal-panel px-1.5 text-xs font-semibold uppercase tracking-wide text-ink outline-hidden selection:bg-brand"
          aria-label={copy.renameSection.replace("{name}", () => section.title)}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            if (consumeSuppressedClick()) return;
            onToggle();
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onStartRename();
          }}
          className="min-w-0 flex-1 truncate text-left uppercase"
          title={copy.renameHint}
        >
          {section.title}
        </button>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        data-watchlist-no-drag
        className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint opacity-0 transition-opacity hover:bg-bear/10 hover:text-bear focus-visible:opacity-100 group-hover:opacity-100"
        aria-label={copy.deleteNamedSection.replace("{name}", () => section.title)}
        title={copy.deleteSection}
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

export function WatchlistGroupRow({
  groupKey,
  label,
  collapsed,
  onToggle,
}: {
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
      <ChevronDown
        size={13}
        className={cn("shrink-0 tv-chevron-spring", collapsed && "-rotate-90")}
      />
      <span className="truncate">{label}</span>
    </button>
  );
}

interface RowProps {
  ticker: string;
  active: boolean;
  readOnly: boolean;
  onSelect: (t: string) => void;
  onRemove: (t: string) => void;
  onContextMenu: (e: React.MouseEvent, ticker: string) => void;
  dragging: boolean;
  columns: readonly WatchlistColumnKey[];
  gridTemplate: string;
  display: WatchlistDisplayOptions;
  dropEdge: SymbolDropEdge | null;
  index: number;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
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
}: RowProps) {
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

export function AddSymbol({
  language,
  onAdd,
  existing,
  readOnly,
}: {
  language: AppLanguage;
  onAdd: (t: string) => void;
  existing: string[];
  readOnly: boolean;
}) {
  const [q, setQ] = useState("");
  const marketSymbols = useMarketSymbols();
  const avail = marketSymbols.filter((s) => !existing.includes(s.id));
  const filtered = avail.filter(
    (s) =>
      s.id.toLowerCase().includes(q.toLowerCase()) ||
      s.name.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Dropdown
      align="right"
      width={300}
      trigger={() => (
        <button
          type="button"
          aria-label={translate(language, "watchlist.action.addSymbol")}
          disabled={readOnly}
          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-ink transition-colors hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path fill="currentColor" d="M7 13h7V6h1v7h7v1h-7v7h-1v-7H7v-1z" />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-1.5 border-b border-terminal-border px-3 pb-2 pt-1">
            <Search size={13} className="text-ink-faint" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={translate(language, "watchlist.action.searchSymbol")}
              className="w-full bg-transparent text-xs text-ink outline-hidden placeholder:text-ink-faint"
            />
          </div>
          <div className="max-h-64 overflow-auto py-1">
            {filtered.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  onAdd(s.id);
                  close();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-terminal-hover"
              >
                <SymbolLogo id={s.id} />
                <span className="text-xs font-semibold text-ink">{s.id}</span>
                <span className="min-w-0 flex-1 truncate text-2xs text-ink-muted">
                  {s.name}
                </span>
                <span className="rounded-sm bg-terminal-hover px-1.5 py-0.5 text-xs uppercase text-ink-faint">
                  {s.exchange}
                </span>
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-3 text-center text-2xs text-ink-faint">
                {translate(language, "watchlist.action.emptyAdd")}
              </div>
            )}
          </div>
        </div>
      )}
    </Dropdown>
  );
}
