import { isRecord } from "@/utils/isRecord";
import { DEFAULT_CHART_SETTINGS } from "./chartSettingsDefaults";
import {
  sanitizeAppearanceSettings,
  sanitizeScaleSettings,
} from "./chartSettingsScaleAndAppearance";
import {
  sanitizeStatusSettings,
  sanitizeSymbolSettings,
} from "./chartSettingsSymbolAndStatus";
import {
  sanitizeAlertSettings,
  sanitizeEventSettings,
  sanitizeTradingSettings,
} from "./chartSettingsTradingAndEvents";
import {
  CHART_SETTINGS_TAB_IDS,
  type ChartSettings,
  type ChartSettingsTab,
} from "./chartSettingsTypes";

export function sanitizeChartSettingsTab(value: unknown): ChartSettingsTab {
  return typeof value === "string" &&
      (CHART_SETTINGS_TAB_IDS as readonly string[]).includes(value)
    ? value as ChartSettingsTab
    : "symbol";
}

export function sanitizeChartSettings(value: unknown): ChartSettings {
  const stored = isRecord(value) ? value : {};
  return {
    symbol: sanitizeSymbolSettings(stored.symbol),
    status: sanitizeStatusSettings(stored.status),
    scales: sanitizeScaleSettings(stored.scales),
    appearance: sanitizeAppearanceSettings(stored.appearance),
    trading: sanitizeTradingSettings(stored.trading),
    alerts: sanitizeAlertSettings(stored.alerts),
    events: sanitizeEventSettings(stored.events),
  };
}

/** One-time compatibility migration for the TradingView-like default line styles. */
export function migrateGridCrosshairStyles(value: unknown): ChartSettings {
  const settings = sanitizeChartSettings(value);
  return {
    ...settings,
    appearance: {
      ...settings.appearance,
      vertGridStyle: "dotted",
      horzGridStyle: "dotted",
      crosshairStyle: "dashed",
    },
  };
}

/** One-time chart-only preference migration to the current TV-style defaults. */
export function migrateChartSettingsToTradingViewDefaults(): ChartSettings {
  return sanitizeChartSettings(DEFAULT_CHART_SETTINGS);
}
