import { PenLine, RotateCcw, Trash2 } from "lucide-react";
import type { Alert } from "@/store/alertStore";
import { SymbolLogo } from "@/components/watchlist/SymbolLogo";
import type { AlertPanelCopyKey } from "./alertPanelCopy";
import type { AlertPanelLogRow } from "./alertPanelModel";

type PanelCopy = (
  key: AlertPanelCopyKey,
  variables?: Record<string, string | number>,
) => string;

export interface AlertDisplayOptions {
  customName: boolean;
  message: boolean;
  sourceIcon: boolean;
  symbolLogo: boolean;
  lastTriggered: boolean;
}

export interface LogDisplayOptions {
  customName: boolean;
  message: boolean;
  symbolLogo: boolean;
  webhookStatus: boolean;
}

function Switch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-testid="alert-enabled-switch"
      onClick={onChange}
      className={
        "flex h-[18px] w-8 shrink-0 items-center rounded-full border px-[2px] transition-colors " +
        (on
          ? "border-[#2962ff] bg-[#2962ff]"
          : "border-terminal-border-strong bg-terminal-panel-3")
      }
    >
      <span
        className={
          "h-3 w-3 rounded-full bg-white shadow-sm transition-transform " +
          (on ? "translate-x-[13px]" : "translate-x-0")
        }
      />
    </button>
  );
}

export function AlertPanelAlertRow({
  alert,
  display,
  conditionText,
  expiryText,
  lastTriggeredText,
  copy,
  onEdit,
  onSelectSymbol,
  onDelete,
  onToggle,
}: {
  alert: Alert;
  display: AlertDisplayOptions;
  conditionText: string;
  expiryText: string;
  lastTriggeredText?: string;
  copy: PanelCopy;
  onEdit: () => void;
  onSelectSymbol: () => void;
  onDelete: () => void;
  onToggle: () => void;
}) {
  return (
    <div
      data-testid="alert-row"
      data-alert-id={alert.id}
      className="group flex items-start gap-3 border-b border-terminal-border/70 px-4 py-3"
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          {display.sourceIcon && alert.source && (
            <PenLine
              size={13}
              aria-label={copy("drawingTarget")}
              className="shrink-0 text-ink-faint"
            />
          )}
          {display.symbolLogo && <SymbolLogo id={alert.symbol} size={18} />}
          <button
            type="button"
            onClick={onSelectSymbol}
            aria-label={copy("openSymbol") + " " + alert.symbol}
            className="truncate tabular-nums text-sm font-semibold text-ink hover:underline"
          >
            {alert.symbol}
          </button>
          {display.customName && alert.note && (
            <span className="truncate text-xs text-ink-muted">{alert.note}</span>
          )}
          {alert.recurring && (
            <span className="rounded bg-terminal-panel-3 px-1 text-xs text-ink-faint">
              {copy("repeating")}
            </span>
          )}
          {!alert.enabled && (
            <span className="rounded bg-terminal-panel-3 px-1 text-xs text-ink-faint">
              {copy("inactive")}
            </span>
          )}
          {alert.status === "triggered" && (
            <span className="rounded bg-choch/15 px-1 text-xs text-choch">
              {copy("triggered")}
            </span>
          )}
          {alert.status === "expired" && (
            <span className="rounded bg-bear/10 px-1 text-xs text-bear">
              {copy("expired")}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={copy("editAlert")}
          className="mt-0.5 block w-full truncate text-left text-sm text-ink-muted hover:text-ink"
        >
          {conditionText}
        </button>
        {display.message && alert.message && (
          <div className="mt-1 truncate text-xs text-ink-faint">{alert.message}</div>
        )}
        <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-faint">
          <span>{alert.recurring ? copy("repeating") : copy("onlyOnce")}</span>
          <span aria-hidden>·</span>
          <span className="truncate">{expiryText}</span>
          {display.lastTriggered && lastTriggeredText && (
            <>
              <span aria-hidden>·</span>
              <span className="truncate">
                {copy("lastTriggered")}: {lastTriggeredText}
              </span>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 pt-0.5">
        <button
          type="button"
          onClick={onDelete}
          aria-label={copy("deleteAlert")}
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint opacity-0 transition-opacity hover:bg-terminal-panel-3 hover:text-bear focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Trash2 size={14} />
        </button>
        <Switch
          on={alert.enabled}
          label={alert.enabled ? copy("disableAlert") : copy("enableAlert")}
          onChange={onToggle}
        />
      </div>
    </div>
  );
}

export function AlertPanelLogRow({
  row,
  display,
  copy,
  timeLabel,
  onRearm,
}: {
  row: AlertPanelLogRow;
  display: LogDisplayOptions;
  copy: PanelCopy;
  timeLabel: string;
  onRearm: () => void;
}) {
  return (
    <div
      data-testid="alert-log-row"
      data-alert-id={row.alertId}
      className="flex items-start gap-3 border-b border-terminal-border/70 px-4 py-2.5"
    >
      {display.symbolLogo && <SymbolLogo id={row.symbol} size={18} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate tabular-nums text-xs font-semibold text-ink">
            {display.customName && row.name ? row.name : row.symbol}
          </span>
          <span
            className={
              "rounded px-1 text-xs " +
              (row.kind === "triggered"
                ? "bg-choch/15 text-choch"
                : row.kind === "expired"
                  ? "bg-bear/10 text-bear"
                  : "bg-terminal-panel-3 text-ink-faint")
            }
          >
            {copy(row.kind)}
          </span>
        </div>
        <div className="mt-1 truncate text-xs text-ink-muted">{row.detail}</div>
        {display.message && row.message && (
          <div className="mt-1 truncate text-xs text-ink-faint">{row.message}</div>
        )}
        {display.webhookStatus && (
          <div className="mt-1 truncate text-xs text-ink-faint">
            {copy("webhookStatus")}:{" "}
            {row.webhookEnabled === undefined
              ? copy("unavailableSetting")
              : copy(row.webhookEnabled ? "webhookEnabled" : "webhookDisabled")}
          </div>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="whitespace-nowrap text-xs text-ink-faint">{timeLabel}</span>
        {row.kind === "triggered" && row.alertId && (
          <button
            type="button"
            onClick={onRearm}
            aria-label={copy("restartAlert")}
            className="rounded p-0.5 text-ink-faint hover:bg-terminal-hover hover:text-[#2962ff]"
          >
            <RotateCcw size={12} />
          </button>
        )}
      </div>
    </div>
  );
}
