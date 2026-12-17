"use client";

import { Check } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import type { AppLanguage } from "@/i18n/localization";
import { cn } from "@/utils/cn";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import type {
  WatchlistColumn,
  WatchlistDisplayOptions,
  WatchlistDisplayOption,
  WatchlistGroupBy,
} from "./watchlistView";

interface WatchlistSettingsMenuProps {
  language: AppLanguage;
  tableView: boolean;
  groupBy: WatchlistGroupBy;
  columns: readonly WatchlistColumn[];
  display: WatchlistDisplayOptions;
  onTableViewChange: (enabled: boolean) => void;
  onGroupByChange: (groupBy: WatchlistGroupBy) => void;
  onColumnToggle: (column: WatchlistColumn) => void;
  onDisplayToggle: (option: WatchlistDisplayOption) => void;
}

export function WatchlistSettingsMenu({
  language,
  tableView,
  groupBy,
  columns,
  display,
  onTableViewChange,
  onGroupByChange,
  onColumnToggle,
  onDisplayToggle,
}: WatchlistSettingsMenuProps) {
  const copy = WATCHLIST_COPY[language];
  return (
    <Dropdown
      align="right"
      width={222}
      panelClassName="rounded-[10px] border-terminal-border bg-terminal-panel p-[5px]"
      trigger={(open) => (
        <button
          type="button"
          aria-label={copy.settings}
          aria-expanded={open}
          className={cn(
            "flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[8px] border-2 border-transparent bg-clip-padding text-ink hover:bg-terminal-hover focus-ring",
            open && "bg-[#ebebeb] dark:bg-terminal-hover",
          )}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0z" />
          </svg>
        </button>
      )}
    >
      {() => (
        <div>
          <button
            type="button"
            role="switch"
            aria-checked={tableView}
            onClick={() => onTableViewChange(!tableView)}
            className="flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[14px] text-ink hover:bg-terminal-hover"
          >
            <span className="min-w-0 truncate">{copy.tableView}</span>
            <span
              className={cn(
                "relative h-5 w-[38px] shrink-0 rounded-full",
                tableView ? "bg-[#222222] dark:bg-[#464646]" : "bg-[#a3a6af] dark:bg-[#707070]",
              )}
            >
              <span
                className={cn(
                  "absolute top-[3px] h-[14px] w-[14px] rounded-full bg-white",
                  tableView ? "right-[3px]" : "left-[3px]",
                )}
              />
            </span>
          </button>
          <GroupAndColumnOptions
            language={language}
            groupBy={groupBy}
            columns={columns}
            onGroupByChange={onGroupByChange}
            onColumnToggle={onColumnToggle}
          />
          <DisplayOptions language={language} display={display} onDisplayToggle={onDisplayToggle} />
        </div>
      )}
    </Dropdown>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <div className="mt-1.5 flex min-h-[31px] items-center border-t border-terminal-border px-2 pt-1 text-[11px] text-ink-faint">
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

function CheckboxRow({
  label,
  checked,
  disabled = false,
  onClick,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span
        className={cn(
          "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] border border-current",
          checked && !disabled && "border-transparent bg-[#222222] text-white dark:bg-[#464646]",
          checked && disabled && "border-transparent bg-[#d1d1d1] text-white dark:bg-[#555555] dark:text-[#a3a3a3]",
        )}
      >
        {checked && <Check size={14} strokeWidth={2} aria-hidden="true" />}
      </span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

function GroupAndColumnOptions({
  language, groupBy, columns, onGroupByChange, onColumnToggle,
}: Pick<WatchlistSettingsMenuProps,
  "language" | "groupBy" | "columns" | "onGroupByChange" | "onColumnToggle"
>) {
  const copy = WATCHLIST_COPY[language];
  const groupOptions: Array<{ value: WatchlistGroupBy; label: string; disabled?: boolean }> = [
    { value: "none", label: copy.groupNone },
    { value: "custom", label: copy.groupCustom },
    { value: "currency", label: copy.groupCurrency },
    { value: "assetClass", label: copy.groupAssetType },
    { value: "sector", label: copy.groupSector, disabled: true },
    { value: "exchange", label: copy.groupExchange },
  ];
  const columnOptions: Array<{ value: WatchlistColumn; label: string; disabled?: boolean }> = [
    { value: "last", label: copy.columnLast },
    { value: "change", label: copy.columnChange },
    { value: "changePct", label: copy.columnChangePct },
    { value: "volume", label: copy.columnVolume },
    { value: "extendedHours", label: copy.columnExtendedHours, disabled: true },
  ];

  return (
    <>
      <SectionTitle>{copy.grouping}</SectionTitle>
      <div role="radiogroup" aria-label={copy.grouping}>
        {groupOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={groupBy === option.value}
            disabled={option.disabled}
            onClick={() => onGroupByChange(option.value)}
            className={cn(
              "flex min-h-8 w-full items-center rounded-md px-2 py-1 text-left text-[14px] text-ink",
              "disabled:cursor-default disabled:text-ink-faint",
              groupBy === option.value
                ? "bg-[#222222] text-white dark:bg-[#464646]"
                : "enabled:hover:bg-terminal-hover",
            )}
          >
            <span className="min-w-0 truncate">{option.label}</span>
          </button>
        ))}
      </div>
      <SectionTitle>{copy.columns}</SectionTitle>
      {columnOptions.map((option) => (
        <CheckboxRow
          key={option.value}
          label={option.label}
          checked={columns.includes(option.value)}
          disabled={option.disabled}
          onClick={() => onColumnToggle(option.value)}
        />
      ))}
    </>
  );
}

function DisplayOptions({
  language, display, onDisplayToggle,
}: Pick<WatchlistSettingsMenuProps, "language" | "display" | "onDisplayToggle">) {
  const copy = WATCHLIST_COPY[language];
  return (
    <>
      <SectionTitle>{copy.display}</SectionTitle>
      <CheckboxRow
        label={copy.displayLogo}
        checked={display.logo}
        onClick={() => onDisplayToggle("logo")}
      />
      <div role="radiogroup" aria-label={copy.display}>
        {(["symbol", "name"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={display[option]}
            onClick={() => onDisplayToggle(option)}
            className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[14px] text-ink hover:bg-terminal-hover"
          >
            <span
              className={cn(
                "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-current",
                display[option] && "border-transparent bg-[#222222] dark:bg-[#464646]",
              )}
            >
              {display[option] && (
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              )}
            </span>
            <span className="min-w-0 truncate">
              {option === "symbol" ? copy.displaySymbol : copy.displayName}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
