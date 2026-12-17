import { Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { SortMenu } from "./AlertPanelMenus";
import { AlertMoreMenu } from "./AlertMoreMenu";
import { LogMoreMenu } from "./LogMoreMenu";
import type { AlertPanelLogRow as AlertPanelLogEntry } from "./alertPanelModel";
import type { AlertPanelContentProps } from "./AlertPanelContent";

type AlertToolbarProps = Pick<
  AlertPanelContentProps,
  | "copy"
  | "tab"
  | "onCreate"
  | "replayActive"
  | "searchOpen"
  | "setSearchOpen"
  | "setQuery"
  | "sort"
  | "setSort"
  | "alertCount"
  | "activeCount"
  | "inactiveCount"
  | "statusFilter"
  | "setStatusFilter"
  | "currentSymbolOnly"
  | "setCurrentSymbolOnly"
  | "kindFilter"
  | "setKindFilter"
  | "display"
  | "setDisplay"
  | "onRestartInactive"
  | "onPauseAll"
  | "onDeleteInactive"
  | "onDeleteAllAlerts"
  | "onAlertSettings"
  | "notificationSettings"
>;
type LogToolbarProps = Pick<
  AlertPanelContentProps,
  | "copy"
  | "logRows"
  | "onClearLog"
  | "logCurrentSymbolOnly"
  | "setLogCurrentSymbolOnly"
  | "logKindFilter"
  | "setLogKindFilter"
  | "logDisplay"
  | "setLogDisplay"
  | "onDownloadLog"
  | "onAlertSettings"
  | "notificationSettings"
> & { visibleLogRows: AlertPanelLogEntry[] };

export function AlertPanelToolbar(props: AlertToolbarProps & LogToolbarProps) {
  return props.tab === "alerts" ? (
    <AlertPanelAlertToolbar {...props} />
  ) : (
    <AlertPanelLogToolbar {...props} />
  );
}

function AlertPanelAlertToolbar({
  copy,
  onCreate,
  replayActive,
  searchOpen,
  setSearchOpen,
  setQuery,
  sort,
  setSort,
  alertCount,
  activeCount,
  inactiveCount,
  statusFilter,
  setStatusFilter,
  currentSymbolOnly,
  setCurrentSymbolOnly,
  kindFilter,
  setKindFilter,
  display,
  setDisplay,
  onRestartInactive,
  onPauseAll,
  onDeleteInactive,
  onDeleteAllAlerts,
  onAlertSettings,
  notificationSettings,
}: AlertToolbarProps) {
  return (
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
          <path fill="currentColor" d="M13.9 14.1V22h1.2v-7.9H23v-1.2h-7.9V5h-1.2v7.9H6v1.2h7.9Z" />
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
          <path stroke="currentColor" d="M17.4 17.5a7 7 0 1 0-4.9 2c1.9 0 3.64-.76 4.9-2zm0 0l5.1 5" />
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
  );
}

function AlertPanelLogToolbar({
  copy,
  logRows,
  onClearLog,
  logCurrentSymbolOnly,
  setLogCurrentSymbolOnly,
  logKindFilter,
  setLogKindFilter,
  logDisplay,
  setLogDisplay,
  onDownloadLog,
  onAlertSettings,
  notificationSettings,
  visibleLogRows,
}: LogToolbarProps) {
  return (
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
  );
}
