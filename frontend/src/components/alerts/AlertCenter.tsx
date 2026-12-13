"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  Hash,
  Monitor,
  Send,
  Smartphone,
  Volume2,
  X,
} from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  alertCenterOpenAtom,
  createAlertDialogOpenAtom,
  setAlertCenterAtom,
  themeAtom,
} from "@/store/uiStore";
import { setSymbolAtom, symbolAtom } from "@/store/chartStore";
import { getMarketDataState } from "@/store/marketDataStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import {
  useAlertStore,
  CONDITION_LABEL,
  CONDITION_SYMBOL,
  type Alert,
} from "@/store/alertStore";
import { integrationSettingsOpenAtom } from "@/store/integrationSettingsStore";
import { CreateAlertDialog } from "./CreateAlertDialog";
import { chartAlertTargetAtom } from "@/store/chartContextUiStore";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  getBrowserPermission,
  requestBrowserPermission,
  type BrowserPermission,
} from "@/services/notifications/browser";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import {
  getExternalNotificationCapabilities,
  type ExternalNotificationCapabilities,
} from "@/services/notifications/external";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/utils/cn";
import { targetAt } from "@/services/dynamicAlertTargets";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { useI18n } from "@/hooks/useI18n";
import { translateLegacyCopy } from "@/i18n/documentLocalization";
import {
  getAlertPanelCopy,
  type AlertPanelCopyKey,
} from "./alertPanelCopy";
import {
  DEFAULT_ALERT_PANEL_SORT,
  filterAlertPanelRows,
  isPriceAlert,
  isPriceAlertHistoryEntry,
  latestAlertTriggerTimes,
  selectAlertLogEntries,
  serializeAlertLogCsv,
  sortAlertPanelRows,
  type AlertPanelLogRow,
  type AlertPanelSort,
  type AlertPanelStatusFilter,
} from "./alertPanelModel";
import {
  AlertPanelContent,
} from "./AlertPanelContent";
import type {
  AlertDisplayOptions,
  LogDisplayOptions,
} from "./AlertPanelRows";

function useAlertPanelHost(open: boolean): {
  resolved: boolean;
  host: HTMLElement | null;
} {
  const [state, setState] = useState<{
    resolved: boolean;
    host: HTMLElement | null;
  }>({ resolved: false, host: null });

  useEffect(() => {
    if (!open) {
      setState({ resolved: false, host: null });
      return;
    }
    let frame = 0;
    let attempts = 0;
    const find = () => {
      const element = document.querySelector<HTMLElement>("[data-alert-panel-host]");
      if (element) {
        setState({ resolved: true, host: element });
        return;
      }
      if (attempts++ > 8) {
        setState({ resolved: true, host: null });
        return;
      }
      frame = window.requestAnimationFrame(find);
    };
    find();
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return state;
}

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

function SettingRow({
  label,
  icon,
  on,
  onToggle,
  disabled = false,
}: {
  label: string;
  icon: React.ReactNode;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        "flex h-[32px] w-full items-center gap-2 rounded-md px-2 text-left text-[14px]",
        disabled
          ? "cursor-default text-ink-faint opacity-60"
          : "text-ink hover:bg-terminal-hover",
      )}
    >
      <span className={cn("shrink-0", on ? "text-[#2962ff]" : "text-ink-faint")}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "flex h-[18px] w-8 items-center rounded-full border px-[2px]",
          on
            ? "border-[#2962ff] bg-[#2962ff]"
            : "border-terminal-border-strong bg-terminal-panel-2",
        )}
      >
        <span
          className={cn(
            "h-3 w-3 rounded-full bg-white shadow-sm transition-transform",
            on ? "translate-x-[13px]" : "translate-x-0",
          )}
        />
      </span>
    </button>
  );
}

export function AlertCenter() {
  const open = useAtomValue(alertCenterOpenAtom);
  const theme = useAtomValue(themeAtom);
  const setOpen = useSetAtom(setAlertCenterAtom);
  const createOpen = useAtomValue(createAlertDialogOpenAtom);
  const chartAlertTarget = useAtomValue(chartAlertTargetAtom);
  const setChartAlertTarget = useSetAtom(chartAlertTargetAtom);
  const setCreateOpen = useSetAtom(createAlertDialogOpenAtom);
  const setSettingsOpen = useSetAtom(integrationSettingsOpenAtom);
  const { resolved: hostResolved, host: panelHost } = useAlertPanelHost(open);
  const replayActive = Boolean(useReplayClientProjection().snapshot);
  const currentSymbol = useAtomValue(symbolAtom);
  const setChartSymbol = useSetAtom(setSymbolAtom);

  const alerts = useAlertStore((state) => state.alerts);
  const triggered = useAlertStore((state) => state.triggeredAlerts);
  const expired = useAlertStore((state) => state.expiredAlerts);
  const history = useAlertStore((state) => state.history);
  const clearedLogKeys = useAlertStore((state) => state.clearedLogKeys);
  const settings = useAlertStore((state) => state.settings);
  const updateAlert = useAlertStore((state) => state.updateAlert);
  const deleteAlert = useAlertStore((state) => state.deleteAlert);
  const clearAlerts = useAlertStore((state) => state.clear);
  const resetAlert = useAlertStore((state) => state.resetAlert);
  const clearHistory = useAlertStore((state) => state.clearHistory);
  const setSettings = useAlertStore((state) => state.setSettings);
  const editAlert = useAlertStore((state) => state.editAlert);

  const push = usePushNotifications();
  const { refresh: refreshPush } = push;
  const { requestConfirm, dialog } = usePlatformDialog();
  const { language } = useI18n();
  const copy = useCallback(
    (text: string) => translateLegacyCopy(language, text),
    [language],
  );
  const panelCopy = useCallback(
    (key: AlertPanelCopyKey, variables?: Record<string, string | number>) =>
      getAlertPanelCopy(language, key, variables),
    [language],
  );

  const [tab, setTab] = useState<"alerts" | "log">("alerts");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<AlertPanelSort>(DEFAULT_ALERT_PANEL_SORT);
  const [statusFilter, setStatusFilter] = useState<AlertPanelStatusFilter>("all");
  const [currentSymbolOnly, setCurrentSymbolOnly] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | "price">("all");
  const [logCurrentSymbolOnly, setLogCurrentSymbolOnly] = useState(false);
  const [logKindFilter, setLogKindFilter] = useState<"all" | "price">("all");
  const [display, setDisplayState] = useState<AlertDisplayOptions>({
    customName: true,
    message: false,
    sourceIcon: true,
    symbolLogo: true,
    lastTriggered: false,
  });
  const [logDisplay, setLogDisplayState] = useState<LogDisplayOptions>({
    customName: true,
    message: false,
    symbolLogo: true,
    webhookStatus: true,
  });
  const [perm, setPerm] = useState<BrowserPermission>("unsupported");
  const [externalCaps, setExternalCaps] =
    useState<ExternalNotificationCapabilities | null>(null);

  const setDisplay = (key: keyof AlertDisplayOptions) =>
    setDisplayState((value) => ({ ...value, [key]: !value[key] }));
  const setLogDisplay = (key: keyof LogDisplayOptions) =>
    setLogDisplayState((value) => ({ ...value, [key]: !value[key] }));

  useEffect(() => {
    if (open) setPerm(getBrowserPermission());
  }, [open]);

  useEffect(() => {
    if (open) void refreshPush();
  }, [open, refreshPush]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getExternalNotificationCapabilities()
      .then((caps) => {
        if (!cancelled) setExternalCaps(caps);
      })
      .catch(() => {
        if (!cancelled) setExternalCaps(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[data-testid="create-alert-dialog"]')) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  const enableBrowser = async () => {
    if (!settings.browser) {
      if (perm === "denied") return;
      const result = await requestBrowserPermission();
      setPerm(result);
      setSettings({ browser: result === "granted" });
    } else {
      setSettings({ browser: false });
    }
  };

  const togglePush = async () => {
    if (settings.push) {
      await push.disable();
      setSettings({ push: false });
      return;
    }
    if (push.registration) {
      setSettings({ push: true });
      return;
    }
    try {
      await push.enable();
      setSettings({ push: true });
    } catch {
      setSettings({ push: false });
    }
  };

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

  const notificationMenu = (
    <div data-testid="alert-notification-settings" className="p-2">
      <SettingRow
        label={panelCopy("appPopup")}
        icon={<Bell size={14} />}
        on={settings.toast}
        onToggle={() => setSettings({ toast: !settings.toast })}
      />
      <SettingRow
        label={panelCopy("sound")}
        icon={<Volume2 size={14} />}
        on={settings.sound}
        onToggle={() => setSettings({ sound: !settings.sound })}
      />
      <SettingRow
        label={panelCopy("browser")}
        icon={<Monitor size={14} />}
        on={settings.browser && perm === "granted"}
        disabled={perm === "unsupported" || perm === "denied"}
        onToggle={() => void enableBrowser()}
      />
      <SettingRow
        label={panelCopy("push")}
        icon={<Smartphone size={14} />}
        on={settings.push && push.status === "enabled"}
        disabled={
          push.status === "registering" ||
          push.status === "unsupported" ||
          push.status === "unconfigured" ||
          push.status === "denied"
        }
        onToggle={() => void togglePush()}
      />
      <SettingRow
        label={panelCopy("telegram")}
        icon={<Send size={14} />}
        on={settings.telegram && Boolean(externalCaps?.telegram.enabled)}
        disabled={!externalCaps?.telegram.enabled}
        onToggle={() => setSettings({ telegram: !settings.telegram })}
      />
      <SettingRow
        label={panelCopy("discord")}
        icon={<Hash size={14} />}
        on={settings.discord && Boolean(externalCaps?.discord.enabled)}
        disabled={!externalCaps?.discord.enabled}
        onToggle={() => setSettings({ discord: !settings.discord })}
      />
    </div>
  );

  const panelBody = (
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
        notificationSettings={notificationMenu}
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
        (!hostResolved ? null : panelHost ? createPortal(panelBody, panelHost) : panelBody)}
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
