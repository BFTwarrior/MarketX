"use client";

import { useCallback, useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { alertCenterOpenAtom, createAlertDialogOpenAtom, setAlertCenterAtom, themeAtom } from "@/store/uiStore";
import { setSymbolAtom, symbolAtom } from "@/store/chartStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { useAlertStore } from "@/store/alertStore";
import { integrationSettingsOpenAtom } from "@/store/integrationSettingsStore";
import { chartAlertTargetAtom } from "@/store/chartContextUiStore";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { useI18n } from "@/hooks/useI18n";
import { translateLegacyCopy } from "@/i18n/documentLocalization";
import { getAlertPanelCopy, type AlertPanelCopyKey } from "./alertPanelCopy";
import { DEFAULT_ALERT_PANEL_SORT, type AlertPanelSort, type AlertPanelStatusFilter } from "./alertPanelModel";
import type { AlertDisplayOptions, LogDisplayOptions } from "./AlertPanelRows";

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

export function useAlertPanelState() {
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
  const setDisplay = (key: keyof AlertDisplayOptions) =>
    setDisplayState((value) => ({ ...value, [key]: !value[key] }));
  const setLogDisplay = (key: keyof LogDisplayOptions) =>
    setLogDisplayState((value) => ({ ...value, [key]: !value[key] }));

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

  return {
    open, theme, setOpen, createOpen, chartAlertTarget, setChartAlertTarget, setCreateOpen,
    setSettingsOpen, hostResolved, panelHost, replayActive, currentSymbol, setChartSymbol,
    alerts, triggered, expired, history, clearedLogKeys, settings, updateAlert, deleteAlert,
    clearAlerts, resetAlert, clearHistory, setSettings, editAlert, push, requestConfirm,
    dialog, copy, panelCopy, tab, setTab, searchOpen, setSearchOpen, query, setQuery, sort,
    setSort, statusFilter, setStatusFilter, currentSymbolOnly, setCurrentSymbolOnly,
    kindFilter, setKindFilter, logCurrentSymbolOnly, setLogCurrentSymbolOnly, logKindFilter,
    setLogKindFilter, display, logDisplay, setDisplay, setLogDisplay,
  };
}

export type AlertPanelState = ReturnType<typeof useAlertPanelState>;
