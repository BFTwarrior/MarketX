import { TreePalm } from "lucide-react";
import { AlertPanelAlertRow, AlertPanelLogRow } from "./AlertPanelRows";
import type { AlertPanelLogRow as AlertPanelLogEntry } from "./alertPanelModel";
import type { AlertPanelContentProps } from "./AlertPanelContent";

type AlertPanelEntriesProps = Pick<
  AlertPanelContentProps,
  | "tab"
  | "alerts"
  | "filteredAlerts"
  | "logRows"
  | "display"
  | "logDisplay"
  | "copy"
  | "conditionText"
  | "expiryText"
  | "timeText"
  | "lastTriggeredTime"
  | "onCreate"
  | "replayActive"
  | "onEdit"
  | "onSelectSymbol"
  | "onDelete"
  | "onToggleAlert"
  | "onRearm"
> & { visibleLogRows: AlertPanelLogEntry[] };

export function AlertPanelEntries({
  tab,
  alerts,
  filteredAlerts,
  logRows,
  visibleLogRows,
  display,
  logDisplay,
  copy,
  conditionText,
  expiryText,
  timeText,
  lastTriggeredTime,
  onCreate,
  replayActive,
  onEdit,
  onSelectSymbol,
  onDelete,
  onToggleAlert,
  onRearm,
}: AlertPanelEntriesProps) {
  return (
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
          <div className="px-4 py-6 text-center text-sm text-ink-muted">{copy("noAlerts")}</div>
        ) : (
          filteredAlerts.map((alert) => (
            <AlertPanelAlertRow
              key={alert.id}
              alert={alert}
              display={display}
              conditionText={conditionText(alert)}
              expiryText={expiryText(alert)}
              lastTriggeredText={
                display.lastTriggered ? timeText(lastTriggeredTime(alert.id) ?? 0) : undefined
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
          <p className="max-w-[260px] text-base leading-6 text-black dark:text-ink">{copy("logEmpty")}</p>
        </div>
      ) : visibleLogRows.length === 0 ? (
        <div className="px-4 py-6 text-center text-sm text-ink-muted">{copy("noLogMatches")}</div>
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
  );
}
