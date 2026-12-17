"use client";

import { ChevronDown, Plus, Star, Trash2 } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { ToolbarButton } from "./ToolbarButton";
import { cn } from "@/utils/cn";
import type { AppLanguage } from "@/i18n/localization";
import type { Timeframe } from "@/types";
import {
  timeframeMenuLabel,
  timeframeMenuRowLabel,
  timeframeSupportsData,
  type TimeframeMenuGroup,
  type TimeframeMenuItem,
} from "./timeframeSelectorModel";

interface TimeframeMenuGroupsProps {
  groups: readonly TimeframeMenuGroup[];
  collapsedGroups: ReadonlySet<string>;
  toggleGroup: (label: string) => void;
  timeframe: Timeframe;
  favorites: readonly Timeframe[];
  onChange: (timeframe: Timeframe) => void;
  onToggleFavorite: (timeframe: Timeframe) => void;
  onAddCustom: () => void;
  language: AppLanguage;
}

type TimeframeMenuItemProps = Omit<
  TimeframeMenuGroupsProps,
  "groups" | "collapsedGroups" | "toggleGroup" | "onAddCustom"
> & { close: () => void };

export function TimeframeMenuGroups(props: TimeframeMenuGroupsProps) {
  return (
    <Dropdown
      width={196}
      panelClassName="tv-toolbar-menu"
      trigger={(open) => (
        <ToolbarButton
          size="plain"
          active={open}
          aria-label={timeframeMenuLabel("Select interval", props.language)}
          title={timeframeMenuLabel("Select interval (type a number or press ,)", props.language)}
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
              props.onAddCustom();
            }}
            className="flex h-8 w-full items-center gap-2 border-b border-terminal-border px-2 text-left text-[14px] font-normal text-ink transition-colors hover:bg-terminal-hover"
          >
            <Plus size={18} strokeWidth={1} />
            <span className="truncate">{timeframeMenuLabel("Add custom interval...", props.language)}</span>
          </button>
          {props.groups.map((group) => (
            <TimeframeMenuGroup
              key={group.label}
              group={group}
              collapsed={props.collapsedGroups.has(group.label)}
              onToggle={() => props.toggleGroup(group.label)}
              timeframe={props.timeframe}
              favorites={props.favorites}
              onChange={props.onChange}
              onToggleFavorite={props.onToggleFavorite}
              close={close}
              language={props.language}
            />
          ))}
        </div>
      )}
    </Dropdown>
  );
}

function TimeframeMenuGroup({
  group,
  collapsed,
  onToggle,
  ...itemProps
}: {
  group: TimeframeMenuGroup;
  collapsed: boolean;
  onToggle: () => void;
} & TimeframeMenuItemProps) {
  return (
    <div className="border-b border-terminal-border py-1">
      <button
        type="button"
        data-timeframe-group={group.label}
        aria-expanded={!collapsed}
        aria-label={timeframeMenuLabel(group.label, itemProps.language)}
        onClick={onToggle}
        className="flex h-6 w-full items-center justify-between px-2 text-xs font-normal text-ink-muted transition-colors hover:bg-terminal-hover"
      >
        <span>{timeframeMenuLabel(group.label, itemProps.language)}</span>
        <ChevronDown size={12} className={cn("shrink-0 tv-chevron-spring", !collapsed && "rotate-180")} />
      </button>
      {collapsed ? null : (
        <div className="space-y-0">
          {group.items.map((item) => (
            <TimeframeMenuItem
              key={group.label + ":" + item.label}
              item={item}
              custom={group.custom}
              {...itemProps}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TimeframeMenuItem({
  item,
  custom,
  timeframe,
  favorites,
  onChange,
  onToggleFavorite,
  close,
  language,
}: {
  item: TimeframeMenuItem;
  custom?: boolean;
} & TimeframeMenuItemProps) {
  const supported = timeframeSupportsData(item);
  const active = item.timeframe === timeframe;
  const favorite = item.timeframe != null && favorites.includes(item.timeframe);
  const label = timeframeMenuRowLabel(item, language, !custom);
  const toggleItem = (event: React.SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (item.timeframe) onToggleFavorite(item.timeframe);
  };
  const onFavoriteKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    toggleItem(event);
  };

  return (
    <button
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
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {item.timeframe && custom && (
        <span
          role="button"
          tabIndex={0}
          aria-label={timeframeMenuLabel("Delete custom interval", language)}
          title={timeframeMenuLabel("Delete custom interval", language)}
          onClick={toggleItem}
          onKeyDown={onFavoriteKeyDown}
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-xs",
            active ? "text-white" : "text-ink-muted hover:text-ink",
          )}
        >
          <Trash2 size={15} />
        </span>
      )}
      {item.timeframe && !custom && (
        <span
          role="button"
          tabIndex={0}
          aria-label={timeframeMenuLabel(
            favorite ? "Remove from favorite intervals" : "Add to favorite intervals",
            language,
          )}
          title={timeframeMenuLabel(
            favorite ? "Remove from favorite intervals" : "Add to favorite intervals",
            language,
          )}
          onClick={toggleItem}
          onKeyDown={onFavoriteKeyDown}
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-xs",
            active ? (favorite ? "text-white" : "text-white/60") : favorite ? "text-ink" : "text-ink-muted",
          )}
        >
          <Star size={16} fill={favorite ? "currentColor" : "none"} />
        </span>
      )}
    </button>
  );
}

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
