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
  Eraser,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { IconButton } from "@/components/ui/IconButton";
import { SymbolLogo } from "@/components/watchlist/SymbolLogo";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import { translate, type AppLanguage } from "@/i18n/localization";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { useQuote } from "@/hooks/useQuote";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  getWatchlistDisplayName,
  type SortKey,
  type WatchlistList,
  type WatchlistSection,
} from "@/store/watchlistStore";
import type { SymbolDropEdge } from "@/store/watchlistLayout";
import { cn } from "@/utils/cn";
import { fmtPrice } from "@/utils/format";
import type { MarketSessionStatus } from "@/types";
import {
  GRID,
  computeDayRangeProgress,
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
  priceParts,
  type SectionDropEdge,
} from "./watchlistModel";





/**
 * The rows and menus the watchlist renders: the title menu, list menu row,
 * generic menu row, sortable header cell, section row, watch row, sort menu, and
 * the add-symbol box.
 *
 * Extracted from `Watchlist.tsx`. Every one of these is a controlled component —
 * data in through props, changes out through callbacks — so the list keeps all
 * of its state and these only render it. `AddSymbol` owns nothing but its own
 * search box query.
 *
 * Rule for future work: props in, markup out. No atom reads here; if a row needs
 * new data, pass it down rather than reaching for the store.
 */

export function WatchlistSymbolDetails({
  ticker,
  language,
  sessionStatus,
  collapsed,
  onToggleCollapsed,
}: {
  ticker: string;
  language: AppLanguage;
  sessionStatus?: MarketSessionStatus;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const quote = useQuote(ticker);
  const meta = getMarketSymbol(ticker);
  const prec = meta?.pricePrecision ?? 2;
  const pip = meta?.assetClass === "forex" || meta?.assetClass === "metal";
  const [body, supDigit] = priceParts(quote?.last, prec, pip);
  const up = (quote?.change ?? 0) >= 0;
  const chgColor = quote ? (up ? "var(--bull)" : "var(--bear)") : "var(--text-faint)";
  const rangeProgress = computeDayRangeProgress(quote?.last, quote?.low, quote?.high);
  const marketState =
    sessionStatus?.state === "open" || sessionStatus?.state === "closed"
      ? sessionStatus.state
      : meta?.provider === "binance"
        ? "open"
        : undefined;

  return (
    <div
      data-watchlist-symbol-details={ticker}
      className="shrink-0 border-t border-terminal-border bg-terminal-panel px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <SymbolLogo id={ticker} size={22} />
          <span className="truncate text-[14px] font-semibold text-ink">
            {formatWatchlistTicker(ticker)}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand symbol details" : "Collapse symbol details"}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-ink-muted hover:bg-terminal-hover hover:text-ink"
        >
          <ChevronDown
            size={14}
            className={cn("tv-chevron-spring", !collapsed && "rotate-180")}
          />
        </button>
      </div>

      {!collapsed && (
        <div className="mt-1.5 space-y-2">
          {(meta?.name || meta?.exchange || marketState) && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate text-ink-muted">
                {[meta?.name ?? ticker, meta?.exchange].filter(Boolean).join(" · ")}
              </span>
              {marketState && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink-muted">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      marketState === "open" ? "bg-[#089981]" : "bg-ink-faint",
                    )}
                  />
                  {translate(
                    language,
                    marketState === "open" ? "watchlist.details.open" : "watchlist.details.closed",
                  )}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="tnum inline-flex items-baseline text-[22px] font-semibold leading-none text-ink">
              {body}
              {supDigit && <span className="wl-last-price__pip">{supDigit}</span>}
              {meta?.quote && (
                <span className="ml-1 text-xs font-normal text-ink-muted">{meta.quote}</span>
              )}
            </span>
            <span className="tnum text-[12px] font-medium" style={{ color: chgColor }}>
              {fmtChg(quote?.change, prec)} ({fmtChgPct(quote?.changePct)})
            </span>
          </div>

          {quote?.low !== undefined && quote?.high !== undefined && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-ink-faint">
                <span className="tnum">{fmtPrice(quote.low, prec)}</span>
                <span>{translate(language, "watchlist.details.dayRange")}</span>
                <span className="tnum">{fmtPrice(quote.high, prec)}</span>
              </div>
              <div className="relative h-1 w-full overflow-hidden rounded-full bg-terminal-border">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{
                    width: `${Math.round((rangeProgress ?? 0.5) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {(quote?.open !== undefined ||
            quote?.prevClose !== undefined ||
            (quote?.volume !== undefined && quote.volume > 0) ||
            (quote?.bid !== undefined && quote?.ask !== undefined)) && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-terminal-border/70 pt-2 text-xs">
              {quote?.open !== undefined && Number.isFinite(quote.open) && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-ink-faint">
                    {translate(language, "watchlist.details.openPrice")}
                  </span>
                  <span className="tnum text-ink">{fmtPrice(quote.open, prec)}</span>
                </div>
              )}
              {quote?.prevClose !== undefined && Number.isFinite(quote.prevClose) && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-ink-faint">
                    {translate(language, "watchlist.details.prevClose")}
                  </span>
                  <span className="tnum text-ink">{fmtPrice(quote.prevClose, prec)}</span>
                </div>
              )}
              {quote?.volume !== undefined && Number.isFinite(quote.volume) && quote.volume > 0 && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-ink-faint">
                    {translate(language, "watchlist.details.volume")}
                  </span>
                  <span className="tnum text-ink">{fmtWatchlistVolume(quote.volume)}</span>
                </div>
              )}
              {quote?.bid !== undefined &&
                quote?.ask !== undefined &&
                Number.isFinite(quote.bid) &&
                Number.isFinite(quote.ask) && (
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-ink-faint">
                      {translate(language, "watchlist.details.bidAsk")}
                    </span>
                    <span className="tnum text-ink">
                      {fmtPrice(quote.bid, prec)} / {fmtPrice(quote.ask, prec)}
                    </span>
                  </div>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function WatchlistTitleMenu({
  activeId,
  lists,
  language,
  name,
  symbolCount,
  sectionCount,
  readOnly,
  onSelectList,
  onRemoveList,
  onRename,
  onAddSection,
  onClear,
  onCopy,
  onCreate,
}: {
  activeId: string;
  lists: WatchlistList[];
  language: AppLanguage;
  name: string;
  symbolCount: number;
  sectionCount: number;
  readOnly: boolean;
  onSelectList: (listId: string) => void;
  onRemoveList: (listId: string) => void;
  onRename: () => void;
  onAddSection: () => void;
  onClear: () => void;
  onCopy: () => void;
  onCreate: () => void;
}) {
  return (
    <Dropdown
      width={248}
      // Style refresh only. Pixel-level TradingView alignment is intentionally deferred.
      panelClassName="rounded-lg"
      trigger={(open) => (
        <button
          className={cn(
            "-ml-1.5 flex max-w-[180px] items-center gap-1 rounded-sm px-1.5 py-1 text-[14px] font-semibold text-ink hover:bg-terminal-hover focus-ring",
            open && "bg-terminal-hover",
          )}
        >
          <span className="truncate">{name}</span>
          <svg
            aria-hidden="true"
            width="8"
            height="4"
            viewBox="0 0 16 8"
            fill="currentColor"
            className={cn("shrink-0 text-ink-muted tv-chevron-spring", open && "rotate-180")}
          >
            <path d="M0 1.475l7.396 6.04.596.485.593-.49L16 1.39 14.807 0 7.393 6.122 8.58 6.12 1.186.08z" />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div className="py-0.5">
          <div className="max-h-72 overflow-y-auto py-1">
            {lists.map((list) => (
              <WatchlistListMenuRow
                key={list.id}
                active={list.id === activeId}
                canRemove={!list.builtIn && lists.length > 1}
                list={list}
                displayName={getWatchlistDisplayName(list, language)}
                onSelect={() => {
                  onSelectList(list.id);
                  close();
                }}
                onRemove={() => onRemoveList(list.id)}
              />
            ))}
          </div>
          {!readOnly && (
            <>
              <div className="my-1 h-px bg-terminal-border" />
              <WatchlistMenuRow
                icon={<Pencil size={16} />}
                label={translate(language, "watchlist.menu.rename")}
                onClick={() => {
                  close();
                  onRename();
                }}
              />
              <WatchlistMenuRow
                icon={<Plus size={16} />}
                label={translate(language, "watchlist.menu.addSection")}
                onClick={() => {
                  onAddSection();
                  close();
                }}
              >
                <span className="ml-auto text-xs text-ink-faint">
                  {sectionCount + 1}
                </span>
              </WatchlistMenuRow>
              <WatchlistMenuRow
                icon={<Eraser size={16} />}
                label={translate(language, "watchlist.menu.clearList")}
                disabled={symbolCount === 0}
                onClick={() => {
                  onClear();
                  close();
                }}
              />
            </>
          )}
          <div className="my-1 h-px bg-terminal-border" />
          {readOnly && (
            <WatchlistMenuRow
              icon={<Plus size={16} />}
              label={translate(language, "watchlist.menu.copyList")}
              onClick={() => {
                onCopy();
                close();
              }}
            />
          )}
          <WatchlistMenuRow
            icon={<Plus size={16} />}
            label={translate(language, "watchlist.menu.createNew")}
            onClick={() => {
              close();
              onCreate();
            }}
          />
        </div>
      )}
    </Dropdown>
  );
}

export function WatchlistListMenuRow({
  active,
  canRemove,
  list,
  displayName,
  onSelect,
  onRemove,
}: {
  active: boolean;
  canRemove: boolean;
  list: WatchlistList;
  displayName: string;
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
      {canRemove && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className={cn(
            "mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-ink-muted opacity-0 transition-colors hover:bg-terminal-panel hover:text-bear group-hover:opacity-100",
            active && "opacity-60",
          )}
          aria-label={`Remove ${list.name}`}
          title="Remove list"
        >
          <Trash2 size={14} />
        </button>
      )}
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
        "flex h-8 w-full items-center gap-2.5 px-3 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-terminal-hover disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent",
      )}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-ink-muted">
        {icon}
      </span>
      <span>{label}</span>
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
        "flex items-center gap-px text-xs text-ink-faint transition-colors hover:text-ink",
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
        "group relative flex h-[34px] w-full cursor-grab select-none items-center gap-1.5 px-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted transition-colors duration-100 hover:bg-terminal-hover active:cursor-grabbing",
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
        aria-label={collapsed ? "Expand section" : "Collapse section"}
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
          aria-label={`Rename ${section.title}`}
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
          title="Double click to rename section"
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
        aria-label={`Delete ${section.title}`}
        title="Delete section"
      >
        <Trash2 size={12} />
      </button>
    </div>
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
  onPointerDown,
}: RowProps) {
  const quote = useQuote(ticker);
  const meta = getMarketSymbol(ticker);
  const prec = meta?.pricePrecision ?? 2;
  const pip = meta?.assetClass === "forex" || meta?.assetClass === "metal";
  const up = (quote?.change ?? 0) >= 0;
  const chgColor = up ? "var(--bull)" : "var(--bear)";

  const prevPrice = useRef<number | undefined>(undefined);
  const [flash, setFlash] = useState<{ dir: "up" | "down"; seq: number } | null>(
    null,
  );
  useEffect(() => {
    const last = quote?.last;
    if (
      last !== undefined &&
      prevPrice.current !== undefined &&
      last !== prevPrice.current
    ) {
      const dir = last > prevPrice.current ? "up" : "down";
      setFlash((f) => ({ dir, seq: (f?.seq ?? 0) + 1 }));
    }
    prevPrice.current = last;
  }, [quote?.last]);

  const [body, supDigit] = priceParts(quote?.last, prec, pip);

  return (
    <div
      onClick={() => onSelect(ticker)}
      onContextMenu={(e) => onContextMenu(e, ticker)}
      onPointerDown={onPointerDown}
      className={cn(
        GRID,
        "group relative h-[34px] cursor-pointer select-none px-3 transition-[background-color,opacity] duration-100 hover:bg-terminal-hover",
        active && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
        dragging && "opacity-45",
      )}
      data-watchlist-symbol={ticker}
      data-watchlist-symbol-index={index}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-2 right-2 z-20 h-[2px] rounded-full bg-brand shadow-[0_0_8px_rgb(var(--accent-rgb)/.4)] transition-opacity duration-75",
          dropEdge === "before" && "top-0 -translate-y-1/2 opacity-100",
          dropEdge === "after" && "bottom-0 translate-y-1/2 opacity-100",
          !dropEdge && "top-0 opacity-0",
        )}
      />
      <div className="flex min-w-0 items-center gap-1.5">
        <SymbolLogo id={ticker} />
        <span className="truncate text-[13px] font-medium leading-none text-ink">
          {formatWatchlistTicker(ticker)}
        </span>
      </div>

      <div className="mr-[-3px] text-right">
        <span
          key={flash?.seq ?? 0}
          className={cn(
            "tnum wl-last-price inline-flex items-baseline justify-end px-[3px] py-px text-[13px] leading-none text-ink",
            flash?.dir === "up" && "wl-flash-up",
            flash?.dir === "down" && "wl-flash-down",
          )}
        >
          {body}
          {supDigit && (
            <span className="wl-last-price__pip">{supDigit}</span>
          )}
        </span>
      </div>

      <div
        className="tnum truncate text-right text-[13px] leading-none"
        style={{ color: quote ? chgColor : "var(--text-faint)" }}
      >
        {fmtChg(quote?.change, prec)}
      </div>

      <div
        className="tnum relative text-right text-[13px] leading-none"
        style={{ color: quote ? chgColor : "var(--text-faint)" }}
      >
        {fmtChgPct(quote?.changePct)}
        {!readOnly && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRemove(ticker);
            }}
            data-watchlist-no-drag
            className="absolute -right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint hover:bg-bear/10 hover:text-bear group-hover:flex"
            style={{ background: "var(--hover)" }}
            title="Remove"
            aria-label={`Remove ${ticker}`}
          >
            <X size={12} />
          </button>
        )}
      </div>
    </div>
  );
});

export function SortMenu({
  language,
  sortKey,
  sortDir,
  onSort,
}: {
  language: AppLanguage;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  onSort: (k: SortKey) => void;
}) {
  const opts: { key: SortKey; label: string }[] = [
    { key: "manual", label: translate(language, "watchlist.sort.manual") },
    { key: "symbol", label: translate(language, "watchlist.sort.symbol") },
    { key: "price", label: translate(language, "watchlist.sort.price") },
    { key: "changeAbs", label: translate(language, "watchlist.sort.changeAbs") },
    { key: "change", label: translate(language, "watchlist.sort.change") },
    { key: "volume", label: translate(language, "watchlist.sort.volume") },
  ];
  return (
    <Dropdown
      align="right"
      width={160}
      trigger={() => (
        <IconButton size="sm" label={translate(language, "watchlist.action.more")}>
          <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              fill="currentColor"
              d="M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0z"
            />
          </svg>
        </IconButton>
      )}
    >
      {(close) => (
        <div>
          <div className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {translate(language, "watchlist.sort.by")}
          </div>
          {opts.map((o) => (
            <MenuItem
              key={o.key}
              active={o.key === sortKey}
              onClick={() => {
                onSort(o.key);
                close();
              }}
            >
              <span className="flex w-full items-center justify-between gap-3">
                <span>{o.label}</span>
                {o.key === sortKey && (
                  <span className="text-xs text-ink-faint">
                    {sortDir === "asc" ? "\u2191" : "\u2193"}
                  </span>
                )}
              </span>
            </MenuItem>
          ))}
        </div>
      )}
    </Dropdown>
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
        <IconButton size="sm" label={translate(language, "watchlist.action.addSymbol")} disabled={readOnly}>
          <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path fill="currentColor" d="M7 13h7V6h1v7h7v1h-7v7h-1v-7H7v-1z" />
          </svg>
        </IconButton>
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
