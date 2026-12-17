"use client";

import { useMemo } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { getMarketDataState } from "@/store/marketDataStore";
import { CONDITION_LABEL, CONDITION_SYMBOL, type Alert } from "@/store/alertStore";
import { CreateAlertDialog } from "./CreateAlertDialog";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/utils/cn";
import { targetAt } from "@/services/dynamicAlertTargets";
import { type AlertPanelCopyKey } from "./alertPanelCopy";
import {
  filterAlertPanelRows, isPriceAlert, isPriceAlertHistoryEntry, latestAlertTriggerTimes,
  selectAlertLogEntries, serializeAlertLogCsv, sortAlertPanelRows, type AlertPanelLogRow,
} from "./alertPanelModel";
import { AlertPanelContent } from "./AlertPanelContent";
import { useAlertPanelState, type AlertPanelState } from "./useAlertPanelState";
import { AlertNotificationSettings } from "./AlertNotificationSettings";

function pricePrecision(symbol: string): number {
  return getMarketSymbol(symbol)?.pricePrecision ?? 2;
}

function alertConditionText(
  alert: Alert,
  copy: (text: string) => string,
  panelCopy: (key: AlertPanelCopyKey) => string,
): string {
  const target = alert.technicalTarget;
  const precision = pricePrecision(alert.symbol);
  if (!target || target.kind === "fixed-price") {
    return copy(CONDITION_LABEL[alert.condition]) + " " + fmtPrice(alert.price, precision);
  }
  const timestamp = getMarketDataState().quotes[alert.symbol]?.timestamp ?? Date.now();
  const projected = targetAt(target, timestamp);
  if (!projected.active) {
    const targetLabel = panelCopy(target.kind === "dynamic-line" ? "dynamicLine" : "channel");
    return targetLabel + " · " + panelCopy("targetInactive");
  }
  if (target.kind === "dynamic-line") {
    return panelCopy("dynamicLine") + " · " + fmtPrice(projected.lower, precision);
  }
  return (
    panelCopy("channel") + " · " +
    fmtPrice(projected.lower, precision) +
    "–" +
    fmtPrice(projected.upper, precision)
  );
}

function expiryText(alert: Alert, copy: (text: string) => string): string {
  if (alert.expiryKind === "never" || alert.expiresAt === null) {
    return copy("No expiry");
  }
  const date = new Date(alert.expiresAt * 1000);
  return (
    date.getFullYear() +
    "/" +
    String(date.getMonth() + 1).padStart(2, "0") +
    "/" +
    String(date.getDate()).padStart(2, "0") +
    " " +
    String(date.getHours()).padStart(2, "0") +
    ":" +
    String(date.getMinutes()).padStart(2, "0")
  );
}

function toEpochMs(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  return value >= 100_000_000_000 ? value : value * 1000;
}

function logTime(value: number): string {
  const normalized = toEpochMs(value);
  if (normalized === undefined) return "";
  const date = new Date(normalized);
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    date.getFullYear() +
    "/" +
    pad(date.getMonth() + 1) +
    "/" +
    pad(date.getDate()) +
    " " +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

function useAlertRows(panel: AlertPanelState) {
  const {
    currentSymbol, alerts, triggered, expired, history, clearedLogKeys, copy, panelCopy,
    query, sort, statusFilter, currentSymbolOnly, kindFilter,
  } = panel;
  const activeCount = alerts.filter((alert) => alert.enabled).length;
  const inactiveCount = alerts.length - activeCount;

  const filteredAlerts = useMemo(() => {
    const candidates = filterAlertPanelRows(alerts, {
      status: statusFilter,
      kind: kindFilter,
      currentSymbol: currentSymbolOnly ? currentSymbol : null,
      query,
      describe: (alert) => alertConditionText(alert, copy, panelCopy),
    });
    return sortAlertPanelRows(candidates, sort, history);
  }, [alerts, copy, currentSymbol, currentSymbolOnly, history, kindFilter, panelCopy, query, sort, statusFilter]);

  const logRows = useMemo(() => {
    const relatedAlerts = new Map<string, Alert>();
    for (const alert of [...alerts, ...triggered, ...expired]) {
      relatedAlerts.set(alert.id, alert);
    }

    const rows: AlertPanelLogRow[] = [];
    const visible = selectAlertLogEntries(triggered, expired, history, clearedLogKeys);
    for (const alert of visible.triggered) {
      rows.push({
        key: "triggered-" + alert.id,
        kind: "triggered",
        time: toEpochMs(alert.triggeredAt ?? alert.updatedAt) ?? 0,
        symbol: alert.symbol,
        detail:
          alertConditionText(alert, copy, panelCopy) +
          (alert.triggerPrice != null
            ? " @ " + fmtPrice(alert.triggerPrice, pricePrecision(alert.symbol))
            : ""),
        alertId: alert.id,
        name: alert.note || undefined,
        message: alert.message || undefined,
        webhookEnabled: alert.webhook,
        isPrice: isPriceAlert(alert),
      });
    }
    for (const alert of visible.expired) {
      rows.push({
        key: "expired-" + alert.id,
        kind: "expired",
        time: toEpochMs(alert.expiredAt ?? alert.updatedAt) ?? 0,
        symbol: alert.symbol,
        detail: alertConditionText(alert, copy, panelCopy),
        alertId: alert.id,
        name: alert.note || undefined,
        message: alert.message || undefined,
        webhookEnabled: alert.webhook,
        isPrice: isPriceAlert(alert),
      });
    }
    for (const entry of visible.history) {
      const alert = relatedAlerts.get(entry.alertId);
      rows.push({
        key: "history-" + entry.id,
        kind: "history",
        time: toEpochMs(entry.triggerTime) ?? 0,
        symbol: entry.symbol,
        detail:
          CONDITION_SYMBOL[entry.condition] +
          " " +
          fmtPrice(entry.targetPrice, pricePrecision(entry.symbol)) +
          " @ " +
          fmtPrice(entry.triggerPrice, pricePrecision(entry.symbol)),
        alertId: entry.alertId,
        name: alert?.note || undefined,
        message: alert?.message || undefined,
        webhookEnabled: alert?.webhook,
        isPrice: isPriceAlertHistoryEntry(entry, [...alerts, ...expired, ...triggered], triggered),
      });
    }
    return rows.sort((a, b) => b.time - a.time);
  }, [alerts, clearedLogKeys, copy, expired, history, panelCopy, triggered]);

  const latestTriggerTimeByAlert = useMemo(() => {
    return latestAlertTriggerTimes(
      [...alerts, ...triggered.map((alert) => ({
        ...alert,
        triggeredAt: alert.triggeredAt ?? alert.updatedAt,
      }))],
      history,
    );
  }, [alerts, history, triggered]);

  return { activeCount, inactiveCount, filteredAlerts, logRows, latestTriggerTimeByAlert };
}

function alertActions(panel: AlertPanelState) {
  const {
    alerts, updateAlert, deleteAlert, clearAlerts, clearHistory,
    requestConfirm, panelCopy,
  } = panel;
  const clearLog = () => {
    clearHistory();
  };

  const restartInactive = () => {
    for (const alert of alerts) {
      if (!alert.enabled) updateAlert(alert.id, { enabled: true });
    }
  };

  const pauseAll = () => {
    for (const alert of alerts) {
      if (alert.enabled) updateAlert(alert.id, { enabled: false });
    }
  };

  const deleteAllAlerts = () => {
    const count = alerts.length;
    if (count === 0) return;
    void requestConfirm({
      title: panelCopy("deleteAllConfirmTitle"),
      description: panelCopy("deleteAllConfirmDescription", { count }),
      confirmLabel: panelCopy("confirmDelete"),
      tone: "danger",
    }).then((accepted) => {
      if (accepted) clearAlerts();
    });
  };

  const deleteInactive = () => {
    const inactive = alerts.filter((alert) => !alert.enabled);
    if (inactive.length === 0) return;
    void requestConfirm({
      title: panelCopy("deleteInactiveConfirmTitle"),
      description: panelCopy("deleteInactiveConfirmDescription", {
        count: inactive.length,
      }),
      confirmLabel: panelCopy("confirmDelete"),
      tone: "danger",
    }).then((accepted) => {
      if (accepted) {
        for (const alert of inactive) deleteAlert(alert.id);
      }
    });
  };

  const downloadLog = (rows: readonly AlertPanelLogRow[]) => {
    const csv = serializeAlertLogCsv(rows, {
      time: panelCopy("csvTime"),
      symbol: panelCopy("csvSymbol"),
      event: panelCopy("csvEvent"),
      details: panelCopy("csvDetails"),
      name: panelCopy("customName"),
      message: panelCopy("message"),
      webhook: panelCopy("webhookStatus"),
      history: panelCopy("history"),
      triggered: panelCopy("triggered"),
      expired: panelCopy("expired"),
      enabled: panelCopy("enabled"),
      disabled: panelCopy("disabled"),
      unavailable: panelCopy("unavailableSetting"),
    });
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "alerts-log.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return { clearLog, restartInactive, pauseAll, deleteAllAlerts, deleteInactive, downloadLog };
}

function AlertBody({ panel }: { panel: AlertPanelState }) {
  const { activeCount, inactiveCount, filteredAlerts, logRows, latestTriggerTimeByAlert } = useAlertRows(panel);
  const { clearLog, restartInactive, pauseAll, deleteAllAlerts, deleteInactive, downloadLog } = alertActions(panel);
  const {
    theme, setOpen, setCreateOpen, setSettingsOpen, panelHost, replayActive, currentSymbol,
    setChartSymbol, alerts, updateAlert, deleteAlert, resetAlert, editAlert, copy,
    panelCopy, tab, setTab, searchOpen, setSearchOpen, query, setQuery, sort, setSort,
    statusFilter, setStatusFilter, currentSymbolOnly, setCurrentSymbolOnly, kindFilter,
    setKindFilter, logCurrentSymbolOnly, setLogCurrentSymbolOnly, logKindFilter,
    setLogKindFilter, display, logDisplay, setDisplay, setLogDisplay,
  } = panel;
  return (
    <aside
      data-chart-ui
      data-testid="alert-center"
      className={cn(
        "flex flex-col bg-terminal-panel",
        panelHost
          ? "h-full w-full overflow-hidden rounded-tl-[4px]"
          : "platform-drawer fixed border-l border-terminal-border right-0 top-0 z-901 h-full w-full shadow-floating sm:bottom-0 sm:right-12 sm:top-[38px] sm:h-auto sm:w-[300px] sm:shadow-none",
      )}
      role="dialog"
      aria-modal={panelHost ? undefined : true}
      aria-label={panelCopy("alerts")}
      style={
        {
          "--alert-cta": theme === "light" ? "#222222" : "#2962ff",
        } as React.CSSProperties
      }
    >
      <AlertPanelContent
        copy={panelCopy}
        tab={tab}
        setTab={setTab}
        alerts={alerts}
        filteredAlerts={filteredAlerts}
        logRows={logRows}
        alertCount={alerts.length}
        activeCount={activeCount}
        inactiveCount={inactiveCount}
        currentSymbol={currentSymbol}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        currentSymbolOnly={currentSymbolOnly}
        setCurrentSymbolOnly={setCurrentSymbolOnly}
        kindFilter={kindFilter}
        setKindFilter={setKindFilter}
        logCurrentSymbolOnly={logCurrentSymbolOnly}
        setLogCurrentSymbolOnly={setLogCurrentSymbolOnly}
        logKindFilter={logKindFilter}
        setLogKindFilter={setLogKindFilter}
        display={display}
        setDisplay={setDisplay}
        logDisplay={logDisplay}
        setLogDisplay={setLogDisplay}
        sort={sort}
        setSort={setSort}
        searchOpen={searchOpen}
        setSearchOpen={setSearchOpen}
        query={query}
        setQuery={setQuery}
        replayActive={replayActive}
        notificationSettings={<AlertNotificationSettings panel={panel} />}
        onCreate={() => setCreateOpen(true)}
        onClearLog={clearLog}
        onRestartInactive={restartInactive}
        onPauseAll={pauseAll}
        onDeleteInactive={deleteInactive}
        onDeleteAllAlerts={deleteAllAlerts}
        onAlertSettings={() => setSettingsOpen(true)}
        onDownloadLog={downloadLog}
        onEdit={(alert) => editAlert(alert.id)}
        onSelectSymbol={(alert) => {
          setChartSymbol(alert.symbol);
          setOpen(false);
        }}
        onDelete={(alert) => deleteAlert(alert.id)}
        onToggleAlert={(alert) => updateAlert(alert.id, { enabled: !alert.enabled })}
        onRearm={resetAlert}
        conditionText={(alert) => alertConditionText(alert, copy, panelCopy)}
        expiryText={(alert) => expiryText(alert, copy)}
        timeText={logTime}
        lastTriggeredTime={(id) => latestTriggerTimeByAlert.get(id)}
      />
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label={panelCopy("close")}
        className="sr-only"
      >
        <X size={16} />
      </button>
    </aside>
  );
}

export function AlertCenter() {
  const panel = useAlertPanelState();
  const body = <AlertBody panel={panel} />;
  const {
    open, setOpen, createOpen, chartAlertTarget, setChartAlertTarget, setCreateOpen,
    hostResolved, panelHost, dialog,
  } = panel;
  return (
    <>
      {open && hostResolved && !panelHost && (
        <div
          className="fixed inset-0 z-900 bg-(--scrim) backdrop-blur-xs sm:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}
      {open &&
        (!hostResolved ? null : panelHost ? createPortal(body, panelHost) : body)}
      <CreateAlertDialog
        open={createOpen}
        initialSymbol={chartAlertTarget?.symbol}
        initialPrice={chartAlertTarget?.price}
        onClose={() => {
          setCreateOpen(false);
          setChartAlertTarget(null);
        }}
      />
      {dialog}
    </>
  );
}
