"use client";

import { createPortal } from "react-dom";
import { ChevronDown, Plus, Star, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dropdown } from "@/components/ui/Dropdown";
import { ToolbarButton } from "./ToolbarButton";
import { useTimeframeFavorites } from "@/hooks/useTimeframeFavorites";
import { useI18n } from "@/hooks/useI18n";
import type { Timeframe } from "@/types";
import { cn } from "@/utils/cn";
import {
  CUSTOM_INTERVAL_TYPES,
  type CustomIntervalType,
  customIntervalToTimeframe,
  initiallyCollapsedTimeframeGroups,
  timeframeMenuGroups,
  timeframeShortLabel,
  timeframeMenuLabel,
  timeframeMenuRowLabel,
  timeframeSupportsData,
  timeframeWidthLabel,
  visibleToolbarTimeframes,
} from "./timeframeSelectorModel";

export function TimeframeSelector({
  timeframe,
  onChange,
}: {
  timeframe: Timeframe;
  onChange: (timeframe: Timeframe) => void;
}) {
  const { favorites, toggleFavorite, addFavorite } = useTimeframeFavorites();
  const { language } = useI18n();
  const [customOpen, setCustomOpen] = useState(false);
  // TradingView keeps the collapsed set for the lifetime of the menu, so this
  // lives in component state rather than being derived from the group on every
  // render (that would make a reopened menu forget the user's choice).
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(
    () => new Set(initiallyCollapsedTimeframeGroups()),
  );
  const toggleGroup = useCallback((label: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }, []);

  const visible = useMemo(
    () => visibleToolbarTimeframes(favorites, timeframe),
    [favorites, timeframe],
  );
  // The menu is derived from the same favourite list the toolbar renders, so a
  // width added through the dialog (or restored from the backend) appears in
  // both places at once instead of only in the toolbar.
  const groups = useMemo(() => timeframeMenuGroups(favorites), [favorites]);

  return (
    <div data-toolbar-control="timeframes" className="flex h-[38px] items-center">
      {visible.map((tf) => (
        <ToolbarButton
          key={tf}
          size="chip"
          active={tf === timeframe}
          aria-pressed={tf === timeframe}
          onClick={() => onChange(tf)}
          // TV's interval chips are flush (gap 0) and the label is what sets the
          // width: 6px inline padding + text. Chips are 14px/400, not bold — the
          // active one is marked by the fill layer, not by a heavier weight.
          className="text-sm font-normal"
        >
          <span className={language.startsWith("zh") ? "translate-y-px" : undefined}>
            {timeframeShortLabel(tf, language)}
          </span>
        </ToolbarButton>
      ))}

      <Dropdown
        width={196}
        panelClassName="tv-toolbar-menu"
        trigger={(open) => (
          <ToolbarButton
            size="plain"
            active={open}
            aria-label={timeframeMenuLabel("Select interval", language)}
            title={timeframeMenuLabel("Select interval (type a number or press ,)", language)}
            // 24×38 with an 8×4 chevron — TradingView reserves a narrow slot
            // right after the last chip, not a full 38×38 square.
            className="w-[24px] text-toolbar-ink"
          >
            <span className="top-toolbar-caret-hover">
              <IntervalChevron />
            </span>
          </ToolbarButton>
        )}
      >
        {(close) => (
          <div className="max-h-[calc(100dvh-56px)] overflow-y-auto bg-terminal-raised py-0 text-[14px] font-normal text-ink">
            <button
              type="button"
              onClick={() => {
                close();
                setCustomOpen(true);
              }}
              className="flex h-8 w-full items-center gap-2 border-b border-terminal-border px-2 text-left text-[14px] font-normal text-ink transition-colors hover:bg-terminal-hover"
            >
              <Plus size={18} strokeWidth={1} />
              <span className="truncate">{timeframeMenuLabel("Add custom interval...", language)}</span>
            </button>

            {groups.map((group) => {
              const collapsed = collapsedGroups.has(group.label);
              return (
                <div key={group.label} className="border-b border-terminal-border py-1">
                  <button
                    type="button"
                    data-timeframe-group={group.label}
                    aria-expanded={!collapsed}
                    aria-label={timeframeMenuLabel(group.label, language)}
                    onClick={() => toggleGroup(group.label)}
                    className="flex h-6 w-full items-center justify-between px-2 text-xs font-normal text-ink-muted transition-colors hover:bg-terminal-hover"
                  >
                    <span>{timeframeMenuLabel(group.label, language)}</span>
                    <ChevronDown
                      size={12}
                      className={cn("shrink-0 tv-chevron-spring", !collapsed && "rotate-180")}
                    />
                  </button>
                  {collapsed ? null : (
                    <div className="space-y-0">
                      {group.items.map((item) => {
                    const supported = timeframeSupportsData(item);
                    const active = item.timeframe === timeframe;
                    const favorite =
                      item.timeframe != null &&
                      favorites.includes(item.timeframe);
                    // Rows the active data source cannot serve carry the
                    // "(no data)" suffix so a greyed row states *why* instead of
                    // looking broken. Catalog rows are named by their static
                    // English label; user-added widths have no catalog entry to
                    // look up, so the label is derived from the parsed width.
                    const label = timeframeMenuRowLabel(
                      item,
                      language,
                      !group.custom,
                    );

                    return (
                      <button
                        key={`${group.label}:${item.label}`}
                        type="button"
                        disabled={!supported}
                        title={supported ? undefined : timeframeMenuLabel("No data source for this interval", language)}
                        aria-label={label}
                        onClick={() => {
                          if (!supported || !item.timeframe) return;
                          onChange(item.timeframe);
                          close();
                        }}
                        className={cn(
                          "group mx-1 flex h-8 w-[calc(100%-8px)] items-center gap-2 rounded-[8px] px-2 text-left text-[14px] font-normal transition-colors",
                          active
                            ? "bg-[#303030] text-white"
                            : supported
                              ? "text-ink hover:bg-terminal-hover"
                              : "cursor-default text-ink-muted opacity-55",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {label}
                        </span>
                        {item.timeframe && group.custom && (
                          // A custom row only exists while it is favourited, so
                          // the trash icon is the delete action: unstarring it
                          // removes the row from both the menu and the toolbar.
                          <span
                            role="button"
                            tabIndex={0}
                            aria-label={timeframeMenuLabel("Delete custom interval", language)}
                            title={timeframeMenuLabel("Delete custom interval", language)}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleFavorite(item.timeframe!);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") {
                                return;
                              }
                              event.preventDefault();
                              event.stopPropagation();
                              toggleFavorite(item.timeframe!);
                            }}
                            className={cn(
                              "flex h-6 w-6 shrink-0 items-center justify-center rounded-xs",
                              active ? "text-white" : "text-ink-muted hover:text-ink",
                            )}
                          >
                            <Trash2 size={15} />
                          </span>
                        )}
                        {item.timeframe && !group.custom && (
                          <span
                            role="button"
                            tabIndex={0}
                            aria-label={
                              favorite
                                ? timeframeMenuLabel("Remove from favorite intervals", language)
                                : timeframeMenuLabel("Add to favorite intervals", language)
                            }
                            title={
                              favorite
                                ? timeframeMenuLabel("Remove from favorite intervals", language)
                                : timeframeMenuLabel("Add to favorite intervals", language)
                            }
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleFavorite(item.timeframe!);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") {
                                return;
                              }
                              event.preventDefault();
                              event.stopPropagation();
                              toggleFavorite(item.timeframe!);
                            }}
                            className={cn(
                              "flex h-6 w-6 shrink-0 items-center justify-center rounded-xs",
                              active
                                ? favorite
                                  ? "text-white"
                                  : "text-white/60"
                                : favorite
                                  ? "text-ink"
                                  : "text-ink-muted",
                            )}
                          >
                            <Star
                              size={16}
                              fill={favorite ? "currentColor" : "none"}
                            />
                          </span>
                        )}
                      </button>
                    );
                  })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Dropdown>

      {customOpen && (
        <CustomIntervalDialog
          onClose={() => setCustomOpen(false)}
          onAdd={(nextTimeframe) => {
            addFavorite(nextTimeframe);
            onChange(nextTimeframe);
            setCustomOpen(false);
          }}
        />
      )}
    </div>
  );
}

function CustomIntervalDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (timeframe: Timeframe) => void;
}) {
  const { language } = useI18n();
  const copy = (text: string) => timeframeMenuLabel(text, language);
  const [type, setType] = useState<CustomIntervalType>("minutes");
  const [interval, setInterval] = useState("");
  const [position, setPosition] = useState({ left: 16, top: 56 });
  const inputRef = useRef<HTMLInputElement>(null);
  const resolved = customIntervalToTimeframe(type, interval);

  useEffect(() => {
    // TradingView Desktop 3.4.1 opens a compact editor just below the interval
    // button instead of a centred dialog with a scrim (captured 2026-10-25).
    // Anchor to the toolbar control so the editor tracks the button, and clamp
    // it into the viewport on narrow windows.
    const anchor = document.querySelector('[data-toolbar-control="timeframes"]');
    const rect = anchor?.getBoundingClientRect();
    const width = 268;
    if (rect) {
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(rect.bottom, window.innerHeight - 196)),
      });
    }
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = () => {
    if (!resolved) return;
    onAdd(resolved);
  };

  return createPortal(
    <div
      data-chart-ui
      className="fixed inset-0 z-900"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label={copy("Add custom interval")}
        className="absolute w-[268px] rounded-lg border border-terminal-border bg-terminal-raised p-3 text-[13px] text-ink shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        style={position}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
          <label htmlFor="custom-interval-type" className="text-ink-muted">
            {copy("Type")}
          </label>
          <select
            id="custom-interval-type"
            aria-label="Custom interval type"
            value={type}
            onChange={(event) => setType(event.target.value as CustomIntervalType)}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel px-2 text-[13px] text-ink focus:border-brand focus:outline-hidden"
          >
            {CUSTOM_INTERVAL_TYPES.map((item) => (
              <option key={item} value={item}>
                {copy(item)}
              </option>
            ))}
          </select>

          <label htmlFor="custom-interval-value" className="text-ink-muted">
            {copy("Interval")}
          </label>
          <input
            ref={inputRef}
            id="custom-interval-value"
            aria-label="Custom interval value"
            value={interval}
            inputMode="numeric"
            onChange={(event) => {
              setInterval(event.target.value.replace(/[^\d]/g, ""));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") add();
            }}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel px-2 text-[13px] text-ink focus:border-brand focus:outline-hidden"
          />
        </div>

        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-md border border-terminal-border px-3 text-[13px] text-ink transition-colors hover:bg-terminal-hover"
          >
            {copy("Cancel")}
          </button>
          <button
            type="button"
            disabled={!resolved}
            onClick={add}
            className="h-7 rounded-md bg-[#303030] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#444] disabled:cursor-default disabled:opacity-40"
          >
            {copy("Add")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Interval dropdown chevron.
 *
 * Path and viewBox lifted verbatim from TradingView's own svg
 * (evidence/b2-tv-chain.json): `viewBox="0 0 16 8"` rendered at 8×4, filled with
 * currentColor. A 14px lucide chevron is twice this size and reads as a
 * different control inside the 24px slot.
 */
function IntervalChevron() {
  return (
    <svg
      aria-hidden="true"
      width="8"
      height="4"
      viewBox="0 0 16 8"
      fill="currentColor"
      className="shrink-0 top-toolbar-caret-icon"
    >
      <path d="M0 1.475l7.396 6.04.596.485.593-.49L16 1.39 14.807 0 7.393 6.122 8.58 6.12 1.186.08z" />
    </svg>
  );
}
