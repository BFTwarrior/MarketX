import type { ReactNode } from "react";
import { Dropdown } from "@/components/ui/Dropdown";
import type { Alert } from "@/store/alertStore";
import { cn } from "@/utils/cn";
import type { AlertDisplayOptions, LogDisplayOptions } from "./AlertPanelRows";
import type { AlertPanelCopyKey } from "./alertPanelCopy";
import {
  ALERT_PANEL_SORT_FIELDS,
  type AlertPanelLogRow as AlertPanelLogEntry,
  type AlertPanelSort,
  type AlertPanelStatusFilter,
} from "./alertPanelModel";

export type AlertKindFilter = "all" | "price";
type PanelCopy = (
  key: AlertPanelCopyKey,
  variables?: Record<string, string | number>,
) => string;

const SORT_LABELS: Record<(typeof ALERT_PANEL_SORT_FIELDS)[number], AlertPanelCopyKey> = {
  symbol: "sortSymbol",
  name: "sortName",
  info: "sortInfo",
  createdAt: "sortCreatedAt",
  triggerTime: "sortTriggerTime",
};

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wide text-ink-faint">
      {children}
    </div>
  );
}

function MenuButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function MenuToggle({
  label,
  checked,
  onClick,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]",
          checked
            ? "border-[#2962ff] bg-[#2962ff] text-white"
            : "border-terminal-border-strong text-transparent",
        )}
      >
        ✓
      </span>
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

function MenuChoice({
  label,
  selected,
  onClick,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span
        aria-hidden
        className={cn(
          "h-2 w-2 shrink-0 rounded-full",
          selected ? "bg-[#2962ff]" : "bg-transparent",
        )}
      />
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

function NotificationDetails({
  children,
  copy,
}: {
  children: ReactNode;
  copy: PanelCopy;
}) {
  return (
    <details className="border-t border-terminal-border">
      <summary className="flex h-[32px] cursor-pointer list-none items-center px-3 text-[14px] text-ink hover:bg-terminal-hover">
        {copy("notificationSettings")}
      </summary>
      <div className="px-1 pb-2">{children}</div>
    </details>
  );
}

export function AlertMoreMenu({
  copy,
  alertCount,
  activeCount,
  inactiveCount,
  statusFilter,
  onStatusFilterChange,
  currentSymbolOnly,
  onCurrentSymbolOnlyChange,
  kindFilter,
  onKindFilterChange,
  display,
  onDisplayChange,
  onRestartInactive,
  onPauseAll,
  onDeleteInactive,
  onDeleteAllAlerts,
  onAlertSettings,
  notifications,
}: {
  copy: PanelCopy;
  alertCount: number;
  activeCount: number;
  inactiveCount: number;
  statusFilter: AlertPanelStatusFilter;
  onStatusFilterChange: (value: AlertPanelStatusFilter) => void;
  currentSymbolOnly: boolean;
  onCurrentSymbolOnlyChange: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  onKindFilterChange: (value: AlertKindFilter) => void;
  display: AlertDisplayOptions;
  onDisplayChange: (key: keyof AlertDisplayOptions) => void;
  onRestartInactive: () => void;
  onPauseAll: () => void;
  onDeleteInactive: () => void;
  onDeleteAllAlerts: () => void;
  onAlertSettings: () => void;
  notifications: ReactNode;
}) {
  return (
    <Dropdown
      align="right"
      width={292}
      panelStyle={{ zIndex: 1000 }}
      panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-1 shadow-popover"
      trigger={(isOpen) => (
        <button
          type="button"
          aria-label={copy("more")}
          aria-expanded={isOpen}
          title={copy("more")}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              fill="currentColor"
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0z"
            />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={copy("more")} className="max-h-[min(70vh,620px)] overflow-y-auto">
          <SectionLabel>{copy("alerts")}</SectionLabel>
          <MenuChoice
            label={copy("allCount", { count: alertCount })}
            selected={statusFilter === "all"}
            onClick={() => onStatusFilterChange("all")}
          />
          <MenuChoice
            label={copy("activeCount", { count: activeCount })}
            selected={statusFilter === "active"}
            onClick={() => onStatusFilterChange("active")}
          />
          <MenuChoice
            label={copy("inactiveCount", { count: inactiveCount })}
            selected={statusFilter === "inactive"}
            onClick={() => onStatusFilterChange("inactive")}
          />

          <div className="my-1 border-t border-terminal-border" />
          <SectionLabel>{copy("filterEvents")}</SectionLabel>
          <MenuToggle
            label={copy("currentSymbol")}
            checked={currentSymbolOnly}
            onClick={() => onCurrentSymbolOnlyChange(!currentSymbolOnly)}
          />
          <MenuToggle
            label={copy("currentTimeframe")}
            checked={false}
            disabled
            onClick={() => undefined}
          />
          <MenuChoice
            label={copy("allTypes")}
            selected={kindFilter === "all"}
            onClick={() => onKindFilterChange("all")}
          />
          <MenuChoice
            label={copy("price")}
            selected={kindFilter === "price"}
            onClick={() => onKindFilterChange("price")}
          />
          <MenuChoice
            label={copy("technicalIndicators")}
            selected={false}
            disabled
            onClick={() => undefined}
          />
          <MenuChoice
            label={copy("watchlist")}
            selected={false}
            disabled
            onClick={() => undefined}
          />
          <MenuButton disabled onClick={() => undefined}>
            {copy("alertQuota")}
          </MenuButton>

          <div className="my-1 border-t border-terminal-border" />
          <SectionLabel>{copy("displayOptions")}</SectionLabel>
          {(
            [
              ["customName", "customName"],
              ["message", "message"],
              ["sourceIcon", "sourceIcon"],
              ["symbolLogo", "symbolLogo"],
              ["lastTriggered", "lastTriggered"],
            ] as const
          ).map(([key, label]) => (
            <MenuToggle
              key={key}
              label={copy(label)}
              checked={display[key]}
              onClick={() => onDisplayChange(key)}
            />
          ))}

          <div className="my-1 border-t border-terminal-border" />
          <MenuButton
            disabled={inactiveCount === 0}
            onClick={() => {
              close();
              onRestartInactive();
            }}
          >
            {copy("restartInactive")}
          </MenuButton>
          <MenuButton
            disabled={activeCount === 0}
            onClick={() => {
              close();
              onPauseAll();
            }}
          >
            {copy("pauseAll")}
          </MenuButton>
          <MenuButton
            disabled={inactiveCount === 0}
            onClick={() => {
              close();
              onDeleteInactive();
            }}
          >
            {copy("deleteInactive")}
          </MenuButton>
          <MenuButton
            disabled={alertCount === 0}
            onClick={() => {
              close();
              onDeleteAllAlerts();
            }}
          >
            {copy("deleteAllAlerts")}
          </MenuButton>
          <MenuButton
            onClick={() => {
              close();
              onAlertSettings();
            }}
          >
            {copy("alertSettings")}
          </MenuButton>
          <NotificationDetails copy={copy}>{notifications}</NotificationDetails>
        </div>
      )}
    </Dropdown>
  );
}

export function LogMoreMenu({
  copy,
  logRows,
  currentSymbolOnly,
  onCurrentSymbolOnlyChange,
  kindFilter,
  onKindFilterChange,
  display,
  onDisplayChange,
  onDownload,
  onAlertSettings,
  notifications,
}: {
  copy: PanelCopy;
  logRows: readonly AlertPanelLogEntry[];
  currentSymbolOnly: boolean;
  onCurrentSymbolOnlyChange: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  onKindFilterChange: (value: AlertKindFilter) => void;
  display: LogDisplayOptions;
  onDisplayChange: (key: keyof LogDisplayOptions) => void;
  onDownload: () => void;
  onAlertSettings: () => void;
  notifications: ReactNode;
}) {
  return (
    <Dropdown
      align="right"
      width={292}
      panelStyle={{ zIndex: 1000 }}
      panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-1 shadow-popover"
      trigger={(isOpen) => (
        <button
          type="button"
          aria-label={copy("more")}
          aria-expanded={isOpen}
          title={copy("more")}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              fill="currentColor"
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0z"
            />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={copy("more")} className="max-h-[min(70vh,620px)] overflow-y-auto">
          <MenuButton
            disabled={logRows.length === 0}
            onClick={() => {
              close();
              onDownload();
            }}
          >
            {copy("downloadCsv")}
          </MenuButton>
          <div className="my-1 border-t border-terminal-border" />
          <SectionLabel>{copy("filterEvents")}</SectionLabel>
          <MenuToggle
            label={copy("currentSymbol")}
            checked={currentSymbolOnly}
            onClick={() => onCurrentSymbolOnlyChange(!currentSymbolOnly)}
          />
          <MenuToggle
            label={copy("currentTimeframe")}
            checked={false}
            disabled
            onClick={() => undefined}
          />
          <MenuChoice
            label={copy("allTypes")}
            selected={kindFilter === "all"}
            onClick={() => onKindFilterChange("all")}
          />
          <MenuChoice
            label={copy("price")}
            selected={kindFilter === "price"}
            onClick={() => onKindFilterChange("price")}
          />
          <MenuChoice
            label={copy("technicalIndicators")}
            selected={false}
            disabled
            onClick={() => undefined}
          />
          <MenuChoice
            label={copy("watchlist")}
            selected={false}
            disabled
            onClick={() => undefined}
          />

          <div className="my-1 border-t border-terminal-border" />
          <SectionLabel>{copy("displayOptions")}</SectionLabel>
          {(
            [
              ["customName", "customName"],
              ["message", "message"],
              ["symbolLogo", "symbolLogo"],
              ["webhookStatus", "webhookStatus"],
            ] as const
          ).map(([key, label]) => (
            <MenuToggle
              key={key}
              label={copy(label)}
              checked={display[key]}
              onClick={() => onDisplayChange(key)}
            />
          ))}
          <div className="my-1 border-t border-terminal-border" />
          <MenuButton
            onClick={() => {
              close();
              onAlertSettings();
            }}
          >
            {copy("alertSettings")}
          </MenuButton>
          <NotificationDetails copy={copy}>{notifications}</NotificationDetails>
        </div>
      )}
    </Dropdown>
  );
}

export function SortMenu({
  copy,
  sort,
  onChange,
}: {
  copy: PanelCopy;
  sort: AlertPanelSort;
  onChange: (value: AlertPanelSort) => void;
}) {
  return (
    <Dropdown
      align="right"
      width={248}
      panelStyle={{ zIndex: 1000 }}
      panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-1 shadow-popover"
      trigger={(isOpen) => (
        <button
          type="button"
          aria-label={copy("sort")}
          aria-expanded={isOpen}
          title={copy("sort")}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19.5 18.5h-3M21.5 13.5h-5M23.5 8.5h-7M8.5 7v13.5M4.5 16.5l4 4 4-4"
            />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={copy("sort")} className="max-h-[min(70vh,500px)] overflow-y-auto">
          {ALERT_PANEL_SORT_FIELDS.map((field) => (
            <div key={field} className="px-2 pt-1">
              <div className="px-1 py-1 text-xs font-medium text-ink-muted">
                {copy(SORT_LABELS[field])}
              </div>
              {(["asc", "desc"] as const).map((direction) => {
                const selected =
                  sort.field === field && sort.direction === direction;
                const directionLabel = copy(
                  direction === "asc" ? "ascending" : "descending",
                );
                return (
                  <button
                    key={direction}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      onChange({ field, direction });
                      close();
                    }}
                    className="flex h-[32px] w-full items-center gap-2 rounded px-2 text-left text-[14px] text-ink hover:bg-terminal-hover"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "h-2 w-2 rounded-full",
                        selected ? "bg-[#2962ff]" : "bg-transparent",
                      )}
                    />
                    <span>{directionLabel}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
