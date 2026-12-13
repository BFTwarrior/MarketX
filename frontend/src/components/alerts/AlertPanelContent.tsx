import type { ReactNode } from "react";
import { Trash2, TreePalm } from "lucide-react";
import type { Alert } from "@/store/alertStore";
import { cn } from "@/utils/cn";
import {
  AlertPanelAlertRow,
  AlertPanelLogRow,
  type AlertDisplayOptions,
  type LogDisplayOptions,
} from "./AlertPanelRows";
import type { AlertPanelCopyKey } from "./alertPanelCopy";
import {
  type AlertPanelLogRow as AlertPanelLogEntry,
  type AlertPanelSort,
  type AlertPanelStatusFilter,
} from "./alertPanelModel";
import {
  AlertMoreMenu,
  LogMoreMenu,
  SortMenu,
  type AlertKindFilter,
} from "./AlertPanelMenus";

type PanelTab = "alerts" | "log";
type PanelCopy = (
  key: AlertPanelCopyKey,
  variables?: Record<string, string | number>,
) => string;

export function AlertPanelContent({
  copy,
  tab,
  setTab,
  alerts,
  filteredAlerts,
  logRows,
  alertCount,
  activeCount,
  inactiveCount,
  currentSymbol,
  statusFilter,
  setStatusFilter,
  currentSymbolOnly,
  setCurrentSymbolOnly,
  kindFilter,
  setKindFilter,
  logCurrentSymbolOnly,
  setLogCurrentSymbolOnly,
  logKindFilter,
  setLogKindFilter,
  display,
  setDisplay,
  logDisplay,
  setLogDisplay,
  sort,
  setSort,
  searchOpen,
  setSearchOpen,
  query,
  setQuery,
  replayActive,
  notificationSettings,
  onCreate,
  onClearLog,
  onRestartInactive,
  onPauseAll,
  onDeleteInactive,
  onDeleteAllAlerts,
  onAlertSettings,
  onDownloadLog,
  onEdit,
  onSelectSymbol,
  onDelete,
  onToggleAlert,
  onRearm,
  conditionText,
  expiryText,
  timeText,
  lastTriggeredTime,
}: {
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
}) {
  const currentSymbolKey = currentSymbol.trim().toLocaleUpperCase();
  const visibleLogRows = logRows.filter((row) => {
    if (logCurrentSymbolOnly && row.symbol.trim().toLocaleUpperCase() !== currentSymbolKey) {
      return false;
    }
    if (logKindFilter === "price" && row.isPrice !== true) return false;
    return true;
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 pt-3 pb-0.5">
        <div className="flex h-[34px] w-full items-center gap-[3px] rounded-lg bg-[#f2f2f2] dark:bg-terminal-panel-2 p-[3px]">
          <button
            type="button"
            data-testid="alert-tab-alerts"
            aria-pressed={tab === "alerts"}
            onClick={() => setTab("alerts")}
            className={cn(
              "flex h-[28px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm leading-[18px] font-medium transition-colors",
              tab === "alerts"
                ? "bg-terminal-panel text-ink shadow-sm"
                : "text-[#464646] hover:text-ink dark:text-ink-muted",
            )}
          >
            {copy("alerts")}
            {alertCount > 0 && (
              <span className="rounded-full bg-terminal-panel-3 px-1.5 text-xs text-ink-muted">
                {alertCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="alert-tab-log"
            aria-pressed={tab === "log"}
            onClick={() => setTab("log")}
            className={cn(
              "flex h-[28px] min-w-0 flex-1 items-center justify-center rounded-[5px] text-sm leading-[18px] font-medium transition-colors",
              tab === "log"
                ? "bg-terminal-panel text-ink shadow-sm"
                : "text-[#464646] hover:text-ink dark:text-ink-muted",
            )}
          >
            {copy("log")}
          </button>
        </div>
      </div>

      {tab === "alerts" ? (
        <div className="flex h-[39px] shrink-0 items-center gap-0 border-b border-terminal-border px-2">
          <button
            type="button"
            data-testid="alert-new-header"
            onClick={onCreate}
            disabled={replayActive}
            title={copy("createAlert")}
            aria-label={copy("createAlert")}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink enabled:hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path
                fill="currentColor"
                d="M13.9 14.1V22h1.2v-7.9H23v-1.2h-7.9V5h-1.2v7.9H6v1.2h7.9Z"
              />
            </svg>
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => {
              const next = !searchOpen;
              setSearchOpen(next);
              if (!next) setQuery("");
            }}
            aria-label={copy("search")}
            aria-pressed={searchOpen}
            title={copy("search")}
            className={cn(
              "flex h-[38px] w-[38px] items-center justify-center rounded-md hover:bg-terminal-hover",
              searchOpen ? "text-[#2962ff]" : "text-ink",
            )}
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path
                stroke="currentColor"
                d="M17.4 17.5a7 7 0 1 0-4.9 2c1.9 0 3.64-.76 4.9-2zm0 0l5.1 5"
              />
            </svg>
          </button>
          <SortMenu copy={copy} sort={sort} onChange={setSort} />
          <AlertMoreMenu
            copy={copy}
            alertCount={alertCount}
            activeCount={activeCount}
            inactiveCount={inactiveCount}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            currentSymbolOnly={currentSymbolOnly}
            onCurrentSymbolOnlyChange={setCurrentSymbolOnly}
            kindFilter={kindFilter}
            onKindFilterChange={setKindFilter}
            display={display}
            onDisplayChange={setDisplay}
            onRestartInactive={onRestartInactive}
            onPauseAll={onPauseAll}
            onDeleteInactive={onDeleteInactive}
            onDeleteAllAlerts={onDeleteAllAlerts}
            onAlertSettings={onAlertSettings}
            notifications={notificationSettings}
          />
        </div>
      ) : (
        <div className="flex h-[39px] shrink-0 items-center gap-0 border-b border-terminal-border px-2">
          <button
            type="button"
            data-testid="alert-log-clear"
            disabled={logRows.length === 0}
            onClick={onClearLog}
            title={copy("clearLog")}
            aria-label={copy("clearLog")}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink-muted enabled:hover:bg-terminal-hover enabled:hover:text-ink disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
          >
            <Trash2 size={18} />
          </button>
          <div className="flex-1" />
          <LogMoreMenu
            copy={copy}
            logRows={visibleLogRows}
            currentSymbolOnly={logCurrentSymbolOnly}
            onCurrentSymbolOnlyChange={setLogCurrentSymbolOnly}
            kindFilter={logKindFilter}
            onKindFilterChange={setLogKindFilter}
            display={logDisplay}
            onDisplayChange={setLogDisplay}
            onDownload={() => onDownloadLog(visibleLogRows)}
            onAlertSettings={onAlertSettings}
            notifications={notificationSettings}
          />
        </div>
      )}

      {tab === "alerts" && searchOpen && (
        <div className="shrink-0 border-b border-terminal-border p-2">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={copy("searchAlerts")}
            aria-label={copy("searchAlerts")}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel-2 px-2 text-sm text-ink outline-hidden placeholder:text-ink-faint focus:border-[#2962ff]"
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "alerts" ? (
          alerts.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center gap-5 px-5 py-4 text-center">
              <svg
                width="116"
                height="116"
                viewBox="0 0 116 116"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                className="shrink-0 text-[#131722] dark:text-ink"
                aria-hidden="true"
              >
                <path d="M58 101 A37 37 0 1 1 95 64" />
                <path d="M15.5 37.5 36.5 18.5 M79.5 18.5 100.5 37.5 M58 43V66H41" />
                <path d="M84 71V107 M66 89H102" />
              </svg>
              <p className="max-w-[260px] text-base leading-6 text-black dark:text-ink">
                {copy("alertsEmpty")}
              </p>
              <button
                type="button"
                data-testid="alert-new"
                onClick={onCreate}
                disabled={replayActive}
                title={copy("createAlert")}
                className="flex h-[34px] max-w-full items-center justify-center rounded-lg bg-(--alert-cta) px-3 text-base leading-6 font-normal text-white hover:opacity-90 disabled:cursor-default disabled:opacity-40"
              >
                {copy("createAlert")}
              </button>
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-ink-muted">
              {copy("noAlerts")}
            </div>
          ) : (
            filteredAlerts.map((alert) => (
              <AlertPanelAlertRow
                key={alert.id}
                alert={alert}
                display={display}
                conditionText={conditionText(alert)}
                expiryText={expiryText(alert)}
                lastTriggeredText={
                  display.lastTriggered
                    ? timeText(lastTriggeredTime(alert.id) ?? 0)
                    : undefined
                }
                copy={copy}
                onEdit={() => onEdit(alert)}
                onSelectSymbol={() => onSelectSymbol(alert)}
                onDelete={() => onDelete(alert)}
                onToggle={() => onToggleAlert(alert)}
              />
            ))
          )
        ) : logRows.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-4 p-5 text-center">
            <TreePalm
              aria-hidden="true"
              size={120}
              strokeWidth={0.8}
              strokeLinecap="butt"
              className="shrink-0 text-[#131722] dark:text-ink"
            />
            <p className="max-w-[260px] text-base leading-6 text-black dark:text-ink">
              {copy("logEmpty")}
            </p>
          </div>
        ) : visibleLogRows.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-ink-muted">
            {copy("noLogMatches")}
          </div>
        ) : (
          visibleLogRows.map((row) => (
            <AlertPanelLogRow
              key={row.key}
              row={row}
              display={logDisplay}
              copy={copy}
              timeLabel={timeText(row.time)}
              onRearm={() => row.alertId && onRearm(row.alertId)}
            />
          ))
        )}
      </div>
    </div>
  );
}
