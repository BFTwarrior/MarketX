"use client";
/**
 * Alert Center — TradingView-style docked alerts panel.
 *
 * The shape follows the TradingView (2026-10-25 capture) alerts panel: a 302px
 * panel docked to the left of the right tool rail, a segmented Alerts / Log tab
 * strip, a toolbar with create / search / sort / more, an empty state, and rows
 * with an enable switch. Creating or editing an alert opens the centered
 * TradingView-style composer (`CreateAlertDialog` / `AlertEditDialog`).
 *
 * Pure UI over `alertStore`; the engine (mounted in GlobalRuntime) evaluates.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  Hash,
  Monitor,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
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
import { setSymbolAtom } from "@/store/chartStore";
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
  NOTIFICATION_PERMISSION_BLOCKED_MESSAGE,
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
import { Dropdown } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import { translateLegacyCopy } from "@/i18n/documentLocalization";

type PanelTab = "alerts" | "log";

/**
 * The desktop layout owns the docked alert column (`[data-alert-panel-host]`
 * inside `TerminalLayout`). When that slot exists we portal the panel into it so
 * the chart is squeezed — exactly how TradingView Desktop docks its alerts
 * panel. The column defaults to TradingView's measured 302px and is resizable
 * within the sidebar bounds; without the slot (the trade workspace has no
 * `TerminalLayout`) we fall back to the full-screen drawer.
 *
 * `resolved` tells the caller whether the lookup has finished, so a desktop
 * open never paints one frame of the drawer before docking.
 */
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
      // The layout commits in the same React pass; give it a few frames before
      // concluding that this shell has no dock slot at all.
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

/** "crosses 80,472.4" — the same shape TradingView prints under an alert row. */
function alertConditionText(alert: Alert, copy: (text: string) => string): string {
  const target = alert.technicalTarget;
  const precision = pricePrecision(alert.symbol);
  if (!target || target.kind === "fixed-price") {
    return `${copy(CONDITION_LABEL[alert.condition])} ${fmtPrice(alert.price, precision)}`;
  }
  const timestamp = getMarketDataState().quotes[alert.symbol]?.timestamp ?? Date.now();
  const projected = targetAt(target, timestamp);
  if (!projected.active) {
    return target.kind === "dynamic-line" ? "Dynamic line · inactive" : "Channel · inactive";
  }
  if (target.kind === "dynamic-line") {
    return `Dynamic line · ${fmtPrice(projected.lower, precision)}`;
  }
  return `Channel · ${fmtPrice(projected.lower, precision)}–${fmtPrice(projected.upper, precision)}`;
}

function expiryText(alert: Alert, copy: (text: string) => string): string {
  if (alert.expiryKind === "never" || alert.expiresAt === null) {
    return copy("No expiry");
  }
  const date = new Date(alert.expiresAt * 1000);
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}/${String(
    date.getDate(),
  ).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function logTime(ms: number | undefined): string {
  const normalized = toEpochMs(ms);
  if (normalized === undefined) return "";
  const date = new Date(normalized);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Alert timestamps arrive in milliseconds or epoch seconds depending on the writer. */
function toEpochMs(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  return value >= 100_000_000_000 ? value : value * 1000;
}

function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-testid="alert-enabled-switch"
      onClick={(event) => {
        event.stopPropagation();
        onChange();
      }}
      className={cn(
        "flex h-[18px] w-8 shrink-0 items-center rounded-full border px-[2px] transition-colors",
        on
          ? "border-[#2962ff] bg-[#2962ff]"
          : "border-terminal-border-strong bg-terminal-panel-3",
      )}
    >
      <span
        className={cn(
          "h-3 w-3 rounded-full bg-white shadow-sm transition-transform",
          on ? "translate-x-[13px]" : "translate-x-0",
        )}
      />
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
  const { resolved: hostResolved, host: panelHost } = useAlertPanelHost(open);
  const replayActive = Boolean(useReplayClientProjection().snapshot);

  const setChartSymbol = useSetAtom(setSymbolAtom);
  const alerts = useAlertStore((s) => s.alerts);
  const triggered = useAlertStore((s) => s.triggeredAlerts);
  const expired = useAlertStore((s) => s.expiredAlerts);
  const history = useAlertStore((s) => s.history);
  const settings = useAlertStore((s) => s.settings);
  const updateAlert = useAlertStore((s) => s.updateAlert);
  const deleteAlert = useAlertStore((s) => s.deleteAlert);
  const clearAlerts = useAlertStore((s) => s.clear);
  const resetAlert = useAlertStore((s) => s.resetAlert);
  const clearHistory = useAlertStore((s) => s.clearHistory);
  const clearTriggered = useAlertStore((s) => s.clearTriggered);
  const clearExpired = useAlertStore((s) => s.clearExpired);
  const setSettings = useAlertStore((s) => s.setSettings);
  const editAlert = useAlertStore((s) => s.editAlert);
  const push = usePushNotifications();
  const { refresh: refreshPush } = push;
  const { requestConfirm, dialog } = usePlatformDialog();
  const { language } = useI18n();
  const copy = useCallback(
    (text: string) => translateLegacyCopy(language, text),
    [language],
  );

  const [tab, setTab] = useState<PanelTab>("alerts");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const setSettingsOpen = useSetAtom(integrationSettingsOpenAtom);
  const [perm, setPerm] = useState<BrowserPermission>("unsupported");
  const [externalCaps, setExternalCaps] =
    useState<ExternalNotificationCapabilities | null>(null);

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
      // The composer owns Escape while it is open; the panel must stay put.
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

  const pushLabel =
    push.status === "registering"
      ? copy("Push…")
      : push.status === "unsupported"
        ? copy("Push unavailable")
        : push.status === "unconfigured"
          ? copy("Push not configured")
          : push.status === "denied"
            ? copy("Push blocked")
            : copy("Push");

  const filteredAlerts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? alerts.filter((alert) =>
          [
            alert.symbol,
            alertConditionText(alert, copy),
            alert.message,
            CONDITION_LABEL[alert.condition],
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle),
        )
      : alerts;
    return [...list].sort((a, b) =>
      newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt,
    );
    // `copy` is memoised on `language`, so it only changes when the user
    // switches language. Leaving it out meant the memo kept matching against
    // the previous language's condition text: after switching, a search for the
    // new language's wording found nothing until the query itself changed.
  }, [alerts, query, newestFirst, copy]);

  const logRows = useMemo(() => {
    type Row = { key: string; kind: "triggered" | "expired" | "history"; time: number; title: string; detail: string; alertId?: string };
    const rows: Row[] = [];
    for (const alert of triggered) {
      rows.push({
        key: `t-${alert.id}`,
        kind: "triggered",
        time: toEpochMs(alert.triggeredAt ?? alert.updatedAt) ?? 0,
        title: alert.symbol,
        detail: `${alertConditionText(alert, copy)}${
          alert.triggerPrice != null
            ? ` @ ${fmtPrice(alert.triggerPrice, pricePrecision(alert.symbol))}`
            : ""
        }`,
        alertId: alert.id,
      });
    }
    for (const alert of expired) {
      rows.push({
        key: `e-${alert.id}`,
        kind: "expired",
        time: toEpochMs(alert.expiredAt ?? alert.updatedAt) ?? 0,
        title: alert.symbol,
        detail: alertConditionText(alert, copy),
        alertId: alert.id,
      });
    }
    for (const entry of history) {
      rows.push({
        key: `h-${entry.id}`,
        kind: "history",
        time: toEpochMs(entry.triggerTime) ?? 0,
        title: entry.symbol,
        detail: `${CONDITION_SYMBOL[entry.condition]} ${fmtPrice(
          entry.targetPrice,
          pricePrecision(entry.symbol),
        )} @ ${fmtPrice(entry.triggerPrice, pricePrecision(entry.symbol))}`,
      });
    }
    return rows.sort((a, b) => b.time - a.time);
  }, [copy, triggered, expired, history]);

  const logCount = triggered.length + expired.length + history.length;

  const clearAllActiveAlerts = () => {
    const count = alerts.length;
    if (!count) return;
    void requestConfirm({
      title: copy("Delete all alerts?"),
      description: copy(`This removes ${count} active alerts.`),
      confirmLabel: copy("Delete all"),
      tone: "danger",
    }).then((accepted) => {
      if (accepted) clearAlerts();
    });
  };

  const clearLog = () => {
    clearTriggered();
    clearExpired();
    clearHistory();
  };

  // The docked panel only exists while `open`, but the centered composer is
  // reachable on its own from the top toolbar button, so it must stay mounted
  // even when the panel is closed.

  const notificationMenu = (
    <div
      data-testid="alert-notification-settings"
      className="w-[248px] p-2"
    >
      <div className="px-2 pb-1.5 pt-1 text-2xs font-semibold uppercase tracking-wide text-ink-faint">
        {copy("Notifications")}
      </div>
      <SettingRow
        label={copy("App popup")}
        icon={<Bell size={14} />}
        on={settings.toast}
        onToggle={() => setSettings({ toast: !settings.toast })}
      />
      <SettingRow
        label={copy("Sound")}
        icon={<Volume2 size={14} />}
        on={settings.sound}
        onToggle={() => setSettings({ sound: !settings.sound })}
      />
      <SettingRow
        label={
          perm === "unsupported"
            ? copy("Browser unavailable")
            : perm === "denied"
              ? copy("Browser blocked")
              : copy("Browser")
        }
        icon={<Monitor size={14} />}
        on={settings.browser && perm === "granted"}
        disabled={perm === "unsupported" || perm === "denied"}
        onToggle={() => void enableBrowser()}
      />
      <SettingRow
        label={pushLabel}
        icon={<Smartphone size={14} />}
        on={settings.push && push.status === "enabled"}
        disabled={
          push.status === "registering" ||
          push.status === "unsupported" ||
          push.status === "denied"
        }
        onToggle={() => void togglePush()}
      />
      <SettingRow
        label={
          externalCaps?.telegram.configured
            ? "Telegram"
            : copy("Telegram · not connected")
        }
        icon={<Send size={14} />}
        on={settings.telegram && Boolean(externalCaps?.telegram.enabled)}
        disabled={!externalCaps?.telegram.enabled}
        onToggle={() => setSettings({ telegram: !settings.telegram })}
      />
      <SettingRow
        label={
          externalCaps?.discord.configured ? "Discord" : copy("Discord · not connected")
        }
        icon={<Hash size={14} />}
        on={settings.discord && Boolean(externalCaps?.discord.enabled)}
        disabled={!externalCaps?.discord.enabled}
        onToggle={() => setSettings({ discord: !settings.discord })}
      />
      {(push.error || perm === "denied") && (
        <div className="mt-1 border-t border-terminal-border px-2 pt-2 text-xs leading-4 text-bear">
          <span className="line-clamp-2">
            {push.error ?? NOTIFICATION_PERMISSION_BLOCKED_MESSAGE}
          </span>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="mt-1 underline decoration-bear/40 underline-offset-2 hover:text-ink"
          >
            {copy("Open settings")}
          </button>
        </div>
      )}
    </div>
  );

  const panelBody = (
      <aside
        data-chart-ui
        data-testid="alert-center"
        className={cn(
          "flex flex-col border-l border-terminal-border bg-terminal-panel",
          panelHost
            // Docked: fills the layout column and squeezes the chart, like the
            // TradingView widgetbar page. Measured shape: no shadow, only the
            // top-left 4px radius, and the rail supplies the 1px right divider.
            ? "h-full w-full overflow-hidden rounded-tl-[4px]"
            : "platform-drawer fixed right-0 top-0 z-901 h-full w-full shadow-floating sm:bottom-0 sm:right-12 sm:top-[38px] sm:h-auto sm:w-[302px] sm:shadow-none",
        )}
        role="dialog"
        aria-modal={panelHost ? undefined : true}
        aria-label="Alert Center"
        style={
          {
            "--alert-cta": theme === "light" ? "#1a1a1a" : "#2962ff",
          } as React.CSSProperties
        }
      >
        {/* Segmented tabs: Alerts / Log (TradingView tab strip) */}
        {/* Segmented tabs (TradingView tab strip). Measured on TradingView
          * Desktop 3.4.1: 300px page, 16px side padding, 268x34 track, two
          * 130x28 segments with a 5px radius. */}
        <div className="shrink-0 px-4 pt-3 pb-0.5">
          <div className="flex h-[34px] rounded-lg border border-terminal-border bg-terminal-panel-2 p-[3px]">
            {(
              [
                ["alerts", "Alerts", alerts.length],
                ["log", "Log", logCount],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                data-testid={`alert-tab-${value}`}
                onClick={() => setTab(value)}
                className={cn(
                  "flex h-[28px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm transition-colors",
                  tab === value
                    ? "bg-terminal-panel font-semibold text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {copy(label)}
                {value === "alerts" && count > 0 && (
                  <span className="rounded-full bg-terminal-panel-3 px-1.5 text-xs font-semibold text-ink-muted">
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Toolbar: create, search, sort, more — TradingView's subheader is a
          39px row with 38x38 hit targets. */}
        <div className="flex h-[39px] shrink-0 items-center gap-0.5 border-b border-terminal-border px-2">
          <button
            type="button"
            data-testid="alert-new-header"
            onClick={() => setCreateOpen(true)}
            disabled={replayActive}
            title={
              replayActive
                ? copy("Alert creation is disabled during Replay")
                : copy("Create alert")
            }
            aria-label={copy("Create alert")}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover disabled:cursor-default disabled:opacity-40"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path fill="currentColor" d="M13.9 14.1V22h1.2v-7.9H23v-1.2h-7.9V5h-1.2v7.9H6v1.2h7.9Z" />
            </svg>
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => {
              setSearchOpen((value) => !value);
              if (searchOpen) setQuery("");
            }}
            aria-label={copy("Search")}
            aria-pressed={searchOpen}
            title={copy("Search")}
            className={cn(
              "flex h-[38px] w-[38px] items-center justify-center rounded-md hover:bg-terminal-hover",
              searchOpen ? "text-[#2962ff]" : "text-ink-muted hover:text-ink",
            )}
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path stroke="currentColor" d="M17.4 17.5a7 7 0 1 0-4.9 2c1.9 0 3.64-.76 4.9-2zm0 0l5.1 5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setNewestFirst((value) => !value)}
            aria-label={copy("Sort")}
            title={copy("Sort")}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink-muted hover:bg-terminal-hover hover:text-ink"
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
          <Dropdown
            align="right"
            width={248}
            panelStyle={{ zIndex: 1000 }}
            panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-0 shadow-popover"
            trigger={(isOpen) => (
              <button
                type="button"
                aria-label={copy("More")}
                aria-expanded={isOpen}
                title={copy("More")}
                className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink-muted hover:bg-terminal-hover hover:text-ink"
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
              <div className="py-1">
                <div className="px-3 py-1">{notificationMenu}</div>
                <div className="my-1 border-t border-terminal-border" />
                {alerts.length > 0 && (
                  <MenuButton
                    onClick={() => {
                      close();
                      clearAllActiveAlerts();
                    }}
                  >
                    {copy("Delete all alerts")}
                  </MenuButton>
                )}
                {logCount > 0 && (
                  <MenuButton
                    onClick={() => {
                      close();
                      clearLog();
                    }}
                  >
                    {copy("Clear log")}
                  </MenuButton>
                )}
                <MenuButton
                  onClick={() => {
                    close();
                    setSettingsOpen(true);
                  }}
                >
                  {copy("Open settings")}
                </MenuButton>
              </div>
            )}
          </Dropdown>
        </div>

        {searchOpen && (
          <div className="shrink-0 border-b border-terminal-border p-2">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy("Search alerts")}
              className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel-2 px-2 text-sm text-ink outline-hidden placeholder:text-ink-faint focus:border-[#2962ff]"
            />
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-auto">
          {tab === "alerts" ? (
            alerts.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 px-7 text-center">
                <svg
                  width="108"
                  height="108"
                  viewBox="9 7 48 48"
                  fill="none"
                  className="shrink-0 text-ink"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M50.2 19.6 42.1 11.7l-1.4 1.4 8.1 7.9 1.4-1.4ZM13.8 19.6l8.1-7.9 1.4 1.4-8.1 7.9-1.4-1.4ZM31 22v10h-7v2h9V22h-2Z"
                  />
                  <path
                    fill="currentColor"
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M32 49c8.837 0 16-7.163 16-16 0-1.1-.111-2.174-.323-3.21A14.006 14.006 0 0 1 46 33c0 7.732-6.268 14-14 14s-14-6.268-14-14 6.268-14 14-14c1.61 0 3.157.272 4.597.772l.668-1.91A16 16 0 1 0 32 49Z"
                  />
                  <path
                    fill="currentColor"
                    d="M46 39v5h-5v2h5v5h2v-5h5v-2h-5v-5h-2Z"
                  />
                </svg>
                <p className="text-sm leading-5 text-ink-muted">
                  {copy("When your conditions are met, we'll notify you immediately. Create an alert to get started.")}
                </p>
                <button
                  type="button"
                  data-testid="alert-new"
                  onClick={() => setCreateOpen(true)}
                  disabled={replayActive}
                  className="flex h-[34px] items-center justify-center rounded-lg bg-(--alert-cta) px-4 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-default disabled:opacity-40"
                >
                  {copy("Create alert")}
                </button>
              </div>
            ) : filteredAlerts.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-ink-muted">
                {copy("No alerts found.")}
              </div>
            ) : (
              <div>
                {filteredAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    role="button"
                    tabIndex={0}
                    data-testid="alert-row"
                    data-alert-id={alert.id}
                    onClick={() => editAlert(alert.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        editAlert(alert.id);
                      }
                    }}
                    className="group flex cursor-pointer items-start gap-3 border-b border-terminal-border/70 px-4 py-3 outline-hidden hover:bg-terminal-hover focus-visible:bg-terminal-hover"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setChartSymbol(alert.symbol);
                            setOpen(false);
                          }}
                          className="truncate tabular-nums text-sm font-semibold text-ink hover:underline"
                          title={alert.symbol}
                        >
                          {alert.symbol}
                        </button>
                        {alert.recurring && (
                          <span className="rounded bg-terminal-panel-3 px-1 text-xs text-ink-faint">
                            {copy("Repeating")}
                          </span>
                        )}
                        {alert.status === "triggered" && (
                          <span className="rounded bg-choch/15 px-1 text-xs text-choch">
                            {copy("Triggered")}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-sm text-ink-muted">
                        {alertConditionText(alert, copy)}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-faint">
                        <span>
                          {alert.recurring ? copy("Repeating") : copy("Only once")}
                        </span>
                        <span aria-hidden>·</span>
                        <span className="truncate">{expiryText(alert, copy)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          deleteAlert(alert.id);
                        }}
                        aria-label={copy("Delete alert")}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint opacity-0 transition-opacity hover:bg-terminal-panel-3 hover:text-bear focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={14} />
                      </button>
                      <Switch
                        on={alert.enabled}
                        label={
                          alert.enabled ? copy("Disable alert") : copy("Enable alert")
                        }
                        onChange={() =>
                          updateAlert(alert.id, { enabled: !alert.enabled })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : logRows.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-7 text-center">
              <Bell size={40} strokeWidth={1.4} className="text-ink-faint" />
              <p className="text-sm leading-5 text-ink-muted">
                {copy("Triggered alerts and alert history will appear here.")}
              </p>
            </div>
          ) : (
            <div>
              {logRows.map((row) => (
                <div
                  key={row.key}
                  data-testid="alert-log-row"
                  className="flex items-start gap-3 border-b border-terminal-border/70 px-4 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate tabular-nums text-xs font-semibold text-ink">
                        {row.title}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1 text-xs",
                          row.kind === "triggered"
                            ? "bg-choch/15 text-choch"
                            : row.kind === "expired"
                              ? "bg-bear/10 text-bear"
                              : "bg-terminal-panel-3 text-ink-faint",
                        )}
                      >
                        {copy(
                          row.kind === "triggered"
                            ? "Triggered"
                            : row.kind === "expired"
                              ? "Expired"
                              : "History",
                        )}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-ink-muted">
                      {row.detail}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="whitespace-nowrap text-xs text-ink-faint">
                      {logTime(row.time)}
                    </span>
                    {row.kind === "triggered" && row.alertId && (
                      <button
                        type="button"
                        onClick={() => resetAlert(row.alertId!)}
                        aria-label={copy("Re-arm alert")}
                        className="rounded p-0.5 text-ink-faint hover:bg-terminal-hover hover:text-[#2962ff]"
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Visually-hidden close affordance (the rail bell toggles the panel). */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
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
        onClose={() => { setCreateOpen(false); setChartAlertTarget(null); }}
      />
      {dialog}
    </>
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
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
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

function MenuButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-sm text-ink hover:bg-terminal-hover"
    >
      {children}
    </button>
  );
}
