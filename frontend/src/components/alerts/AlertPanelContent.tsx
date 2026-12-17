import { AlertPanelTabs } from "./AlertPanelTabs";
import { AlertPanelToolbar } from "./AlertPanelToolbar";
import { AlertPanelEntries } from "./AlertPanelEntries";
import type { ReactNode } from "react";
import type { Alert } from "@/store/alertStore";
import type { AlertDisplayOptions, LogDisplayOptions } from "./AlertPanelRows";
import type { AlertPanelCopyKey } from "./alertPanelCopy";
import {
  type AlertPanelLogRow as AlertPanelLogEntry,
  type AlertPanelSort,
  type AlertPanelStatusFilter,
} from "./alertPanelModel";
import type { AlertKindFilter } from "./AlertPanelMenuItems";

export type PanelTab = "alerts" | "log";
export type PanelCopy = (key: AlertPanelCopyKey, variables?: Record<string, string | number>) => string;

export type AlertPanelContentProps = {
  copy: PanelCopy;
  tab: PanelTab;
  setTab: (tab: PanelTab) => void;
  alerts: Alert[];
  filteredAlerts: Alert[];
  logRows: AlertPanelLogEntry[];
  alertCount: number;
  activeCount: number;
  inactiveCount: number;
  currentSymbol: string;
  statusFilter: AlertPanelStatusFilter;
  setStatusFilter: (value: AlertPanelStatusFilter) => void;
  currentSymbolOnly: boolean;
  setCurrentSymbolOnly: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  setKindFilter: (value: AlertKindFilter) => void;
  logCurrentSymbolOnly: boolean;
  setLogCurrentSymbolOnly: (value: boolean) => void;
  logKindFilter: AlertKindFilter;
  setLogKindFilter: (value: AlertKindFilter) => void;
  display: AlertDisplayOptions;
  setDisplay: (key: keyof AlertDisplayOptions) => void;
  logDisplay: LogDisplayOptions;
  setLogDisplay: (key: keyof LogDisplayOptions) => void;
  sort: AlertPanelSort;
  setSort: (value: AlertPanelSort) => void;
  searchOpen: boolean;
  setSearchOpen: (value: boolean) => void;
  query: string;
  setQuery: (value: string) => void;
  replayActive: boolean;
  notificationSettings: ReactNode;
  onCreate: () => void;
  onClearLog: () => void;
  onRestartInactive: () => void;
  onPauseAll: () => void;
  onDeleteInactive: () => void;
  onDeleteAllAlerts: () => void;
  onAlertSettings: () => void;
  onDownloadLog: (rows: readonly AlertPanelLogEntry[]) => void;
  onEdit: (alert: Alert) => void;
  onSelectSymbol: (alert: Alert) => void;
  onDelete: (alert: Alert) => void;
  onToggleAlert: (alert: Alert) => void;
  onRearm: (alertId: string) => void;
  conditionText: (alert: Alert) => string;
  expiryText: (alert: Alert) => string;
  timeText: (time: number) => string;
  lastTriggeredTime: (alertId: string) => number | undefined;
};

export function AlertPanelContent(props: AlertPanelContentProps) {
  const currentSymbolKey = props.currentSymbol.trim().toLocaleUpperCase();
  const visibleLogRows = props.logRows.filter((row) => {
    if (props.logCurrentSymbolOnly && row.symbol.trim().toLocaleUpperCase() !== currentSymbolKey) {
      return false;
    }
    if (props.logKindFilter === "price" && row.isPrice !== true) return false;
    return true;
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AlertPanelTabs {...props} />
      <AlertPanelToolbar {...props} visibleLogRows={visibleLogRows} />
      {props.tab === "alerts" && props.searchOpen && (
        <div className="shrink-0 border-b border-terminal-border p-2">
          <input
            autoFocus
            value={props.query}
            onChange={(event) => props.setQuery(event.target.value)}
            placeholder={props.copy("searchAlerts")}
            aria-label={props.copy("searchAlerts")}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel-2 px-2 text-sm text-ink outline-hidden placeholder:text-ink-faint focus:border-[#2962ff]"
          />
        </div>
      )}
      <AlertPanelEntries {...props} visibleLogRows={visibleLogRows} />
    </div>
  );
}
