"use client";

import { useEffect, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { chartTimeZoneAtom, setChartTimeZoneAtom } from "@/store/chartStore";
import { themeAtom } from "@/store/uiStore";
import {
  chartSettingsActiveTabAtom,
  chartSettingsDialogOpenAtom,
  chartSettingsAtom,
  DEFAULT_CHART_SETTINGS,
  migrateGridCrosshairStyles,
  saveChartSettingsAtom,
  sanitizeChartSettings,
  sanitizeChartSettingsTab,
  type ChartSettings,
} from "@/store/chartSettingsStore";
import type { SettingsSelectOption } from "./ChartSettingsControls";

const TEMPLATE_STORAGE_KEY = "marketlens.chart-settings.template.v1";
const TEMPLATE_MIGRATION_KEY = "marketlens.chart-settings-migration.template-grid-crosshair-dotted-v1";
const MIGRATION_COMPLETE = "complete";
const DEFAULT_GRID_COLOR = "#202938";
const LIGHT_GRID_COLOR = "#dfe3ea";
const DEFAULT_BACKGROUND_COLOR = "#0b1220";
const LIGHT_BACKGROUND_COLOR = "#ffffff";
const DEFAULT_TEXT_COLOR = "#b8c3d4";
const LIGHT_TEXT_COLOR = "#475467";

export function useChartSettingsDialogState() {
  const open = useAtomValue(chartSettingsDialogOpenAtom);
  const settings = useAtomValue(chartSettingsAtom);
  const theme = useAtomValue(themeAtom);
  const chartTimeZone = useAtomValue(chartTimeZoneAtom);
  const [activeTab, setActiveTab] = useAtom(chartSettingsActiveTabAtom);
  const safeActiveTab = sanitizeChartSettingsTab(activeTab);
  const setOpen = useSetAtom(chartSettingsDialogOpenAtom);
  const saveSettings = useSetAtom(saveChartSettingsAtom);
  const setChartTimeZone = useSetAtom(setChartTimeZoneAtom);
  const [draft, setDraft] = useState<ChartSettings>(settings);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [hasTemplate, setHasTemplate] = useState(false);

  useEffect(() => {
    if (activeTab !== safeActiveTab) setActiveTab(safeActiveTab);
  }, [activeTab, safeActiveTab, setActiveTab]);

  const timeZoneOptions: SettingsSelectOption[] = [
    { value: "exchange", label: "交易所" },
    { value: "UTC", label: "UTC" },
    { value: "Asia/Shanghai", label: "(UTC+8) 上海" },
    { value: "Asia/Hong_Kong", label: "(UTC+8) 香港" },
    { value: "America/New_York", label: "(UTC-5) 纽约" },
    { value: "Europe/London", label: "(UTC+0) 伦敦" },
  ];
  if (!timeZoneOptions.some((option) => option.value === chartTimeZone)) {
    timeZoneOptions.push({ value: chartTimeZone, label: chartTimeZone });
  }

  useEffect(() => {
    if (!open) return;
    const lightTheme = theme === "light";
    setDraft({
      ...settings,
      scales: { ...settings.scales, timeZone: chartTimeZone },
      appearance: {
        ...settings.appearance,
        vertGridColor: [DEFAULT_GRID_COLOR, LIGHT_GRID_COLOR].includes(settings.appearance.vertGridColor)
          ? (lightTheme ? LIGHT_GRID_COLOR : DEFAULT_GRID_COLOR)
          : settings.appearance.vertGridColor,
        horzGridColor: [DEFAULT_GRID_COLOR, LIGHT_GRID_COLOR].includes(settings.appearance.horzGridColor)
          ? (lightTheme ? LIGHT_GRID_COLOR : DEFAULT_GRID_COLOR)
          : settings.appearance.horzGridColor,
        backgroundColor: [DEFAULT_BACKGROUND_COLOR, LIGHT_BACKGROUND_COLOR].includes(settings.appearance.backgroundColor)
          ? (lightTheme ? LIGHT_BACKGROUND_COLOR : DEFAULT_BACKGROUND_COLOR)
          : settings.appearance.backgroundColor,
        textColor: [DEFAULT_TEXT_COLOR, LIGHT_TEXT_COLOR].includes(settings.appearance.textColor)
          ? (lightTheme ? LIGHT_TEXT_COLOR : DEFAULT_TEXT_COLOR)
          : settings.appearance.textColor,
        vertGridStyle: settings.appearance.vertGridStyle ?? "dotted",
        horzGridStyle: settings.appearance.horzGridStyle ?? "dotted",
      },
    });
    setTemplateMenuOpen(false);
    try {
      const savedTemplate = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (savedTemplate && window.localStorage.getItem(TEMPLATE_MIGRATION_KEY) !== MIGRATION_COMPLETE) {
        try {
          const migratedTemplate = migrateGridCrosshairStyles(JSON.parse(savedTemplate) as unknown);
          window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(migratedTemplate));
          window.localStorage.setItem(TEMPLATE_MIGRATION_KEY, MIGRATION_COMPLETE);
        } catch {
          // Leave malformed templates untouched; the normal loader already ignores them.
        }
      } else if (!savedTemplate) {
        window.localStorage.setItem(TEMPLATE_MIGRATION_KEY, MIGRATION_COMPLETE);
      }
      setHasTemplate(Boolean(savedTemplate));
    } catch {
      setHasTemplate(false);
    }
  }, [chartTimeZone, open, settings, theme]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  const update = <K extends keyof ChartSettings,>(section: K, patch: Partial<ChartSettings[K]>) => {
    setDraft((current) => ({
      ...current,
      [section]: { ...current[section], ...patch },
    }) as ChartSettings);
  };
  const close = () => setOpen(false);
  const apply = () => {
    saveSettings(draft);
    setChartTimeZone(draft.scales.timeZone);
    setOpen(false);
  };
  const resetToDefault = () => {
    setDraft(DEFAULT_CHART_SETTINGS);
    setTemplateMenuOpen(false);
  };
  const saveTemplate = () => {
    try {
      window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(draft));
      setHasTemplate(true);
    } catch {
      // Keep the draft usable even when browser storage is unavailable.
    }
    setTemplateMenuOpen(false);
  };
  const loadTemplate = () => {
    try {
      const raw = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") setDraft(sanitizeChartSettings(parsed));
    } catch {
      // A malformed template is ignored; settings are still saved only on Apply.
    }
    setTemplateMenuOpen(false);
  };

  return {
    open,
    activeTab: safeActiveTab,
    setActiveTab,
    draft,
    update,
    timeZoneOptions,
    templateMenuOpen,
    setTemplateMenuOpen,
    hasTemplate,
    close,
    apply,
    resetToDefault,
    saveTemplate,
    loadTemplate,
  };
}
