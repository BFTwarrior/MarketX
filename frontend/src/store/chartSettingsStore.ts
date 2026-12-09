"use client";

import { atom } from "jotai";
import { localStore } from "../services/storage";
import {
  migrateChartSettingsToTradingViewDefaults,
  sanitizeChartSettings,
  migrateGridCrosshairStyles,
  type ChartSettings,
  type ChartSettingsTab,
} from "./chartSettingsModel";

export {
  CHART_CHART_STYLES,
  CHART_SETTINGS_TAB_IDS,
  DEFAULT_CHART_SETTINGS,
  migrateGridCrosshairStyles,
  sanitizeChartSettings,
  sanitizeChartSettingsTab,
} from "./chartSettingsModel";
export type {
  ChartAlignment,
  ChartChartStyle,
  ChartBackgroundStyle,
  ChartLineStyle,
  ChartScaleMode,
  ChartSettings,
  ChartSettingsTab,
  ChartValueUnit,
  ChartVisibility,
} from "./chartSettingsModel";

const STORAGE_KEY = "marketlens.chart-settings.v1";
const GRID_CROSSHAIR_MIGRATION_KEY = "marketlens.chart-settings-migration.grid-crosshair-dotted-v1";
// v2 re-applies the TradingView line-style defaults for profiles that already
// completed the original migration before the live canvas styling was fixed.
// It only touches the three chart line-style fields and leaves every other
// chart setting and non-chart preference intact.
const GRID_CROSSHAIR_MIGRATION_V2_KEY = "marketlens.chart-settings-migration.grid-crosshair-dotted-v2";
const TRADINGVIEW_DEFAULTS_MIGRATION_KEY = "marketlens.chart-settings-migration.tradingview-defaults-v1";
const TRADINGVIEW_MENU_VISUAL_MIGRATION_KEY = "marketlens.chart-settings-migration.tradingview-menu-visual-v2";
// TradingView fuses the price axis with the plot: it draws no vertical line at
// the plot/axis boundary. Profiles stored before that was the default still
// carry `axisBorderVisible: true`, so re-apply it once. Only that one field is
// touched; every other scale, appearance, and non-chart preference is kept.
const TV_PRICE_AXIS_MIGRATION_KEY = "marketlens.chart-settings-migration.tv-price-axis-v1";
const MIGRATION_COMPLETE = "complete";

function loadSettings(): ChartSettings {
  const stored = localStore.get<unknown>(STORAGE_KEY, null);
  if (typeof window !== "undefined") {
    try {
      if (window.localStorage.getItem(TRADINGVIEW_DEFAULTS_MIGRATION_KEY) !== MIGRATION_COMPLETE) {
        const defaults = migrateChartSettingsToTradingViewDefaults();
        localStore.set(STORAGE_KEY, defaults);
        window.localStorage.setItem(TRADINGVIEW_DEFAULTS_MIGRATION_KEY, MIGRATION_COMPLETE);
        window.localStorage.setItem(TRADINGVIEW_MENU_VISUAL_MIGRATION_KEY, MIGRATION_COMPLETE);
        window.localStorage.setItem(GRID_CROSSHAIR_MIGRATION_KEY, MIGRATION_COMPLETE);
        window.localStorage.setItem(GRID_CROSSHAIR_MIGRATION_V2_KEY, MIGRATION_COMPLETE);
        window.localStorage.setItem(TV_PRICE_AXIS_MIGRATION_KEY, MIGRATION_COMPLETE);
        return defaults;
      }
      if (window.localStorage.getItem(GRID_CROSSHAIR_MIGRATION_KEY) !== MIGRATION_COMPLETE) {
        const settings = stored === null ? sanitizeChartSettings(null) : migrateGridCrosshairStyles(stored);
        if (stored !== null) localStore.set(STORAGE_KEY, settings);
        window.localStorage.setItem(GRID_CROSSHAIR_MIGRATION_KEY, MIGRATION_COMPLETE);
        window.localStorage.setItem(GRID_CROSSHAIR_MIGRATION_V2_KEY, MIGRATION_COMPLETE);
        return settings;
      }
      if (window.localStorage.getItem(GRID_CROSSHAIR_MIGRATION_V2_KEY) !== MIGRATION_COMPLETE) {
        const settings = stored === null ? sanitizeChartSettings(null) : migrateGridCrosshairStyles(stored);
        if (stored !== null) localStore.set(STORAGE_KEY, settings);
        window.localStorage.setItem(GRID_CROSSHAIR_MIGRATION_V2_KEY, MIGRATION_COMPLETE);
        return settings;
      }
      if (window.localStorage.getItem(TRADINGVIEW_MENU_VISUAL_MIGRATION_KEY) !== MIGRATION_COMPLETE) {
        const settings = stored === null ? sanitizeChartSettings(null) : sanitizeChartSettings(stored);
        const migrated = {
          ...settings,
          status: { ...settings.status, buySellButtonsVisible: true },
          scales: {
            ...settings.scales,
            previousCloseLabelVisible: false,
            symbolCodeMode: "hidden" as const,
            lockedPriceToBarRatio: 6.5888,
          },
        };
        localStore.set(STORAGE_KEY, migrated);
        window.localStorage.setItem(TRADINGVIEW_MENU_VISUAL_MIGRATION_KEY, MIGRATION_COMPLETE);
        return migrated;
      }
      if (window.localStorage.getItem(TV_PRICE_AXIS_MIGRATION_KEY) !== MIGRATION_COMPLETE) {
        const settings = stored === null ? sanitizeChartSettings(null) : sanitizeChartSettings(stored);
        const migrated = {
          ...settings,
          scales: { ...settings.scales, axisBorderVisible: false },
        };
        localStore.set(STORAGE_KEY, migrated);
        window.localStorage.setItem(TV_PRICE_AXIS_MIGRATION_KEY, MIGRATION_COMPLETE);
        return migrated;
      }
    } catch {
      // Fall through to the sanitized stored profile when storage is unavailable.
    }
  }
  return sanitizeChartSettings(stored);
}

export const chartSettingsAtom = atom<ChartSettings>(loadSettings());

export const saveChartSettingsAtom = atom(
  null,
  (_get, set, next: unknown) => {
    const safe = sanitizeChartSettings(next);
    set(chartSettingsAtom, safe);
    localStore.set(STORAGE_KEY, safe);
  },
);

export const chartSettingsDialogOpenAtom = atom(false);
export const chartSettingsActiveTabAtom = atom<ChartSettingsTab>("symbol");
