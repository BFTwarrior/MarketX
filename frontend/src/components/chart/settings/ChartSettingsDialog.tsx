"use client";

import type { MarketSymbol } from "@/types";
import { symbolSettingsKind } from "./symbolSettings";
import { useI18n } from "@/hooks/useI18n";
import { chartSettingsCopy } from "./chartSettingsCopy";
import { ChartSettingsDialogShell } from "./ChartSettingsDialogShell";
import { ChartSettingsTabContent } from "./ChartSettingsTabContent";
import { useChartSettingsDialogState } from "./useChartSettingsDialogState";

export function ChartSettingsDialog({ market, symbol }: { market?: MarketSymbol; symbol: string }) {
  const { language } = useI18n();
  const copy = (text: string) => chartSettingsCopy(language, text);
  const state = useChartSettingsDialogState();
  if (!state.open) return null;

  return (
    <ChartSettingsDialogShell
      activeTab={state.activeTab}
      setActiveTab={state.setActiveTab}
      content={(
        <ChartSettingsTabContent
          kind={symbolSettingsKind(market, symbol)}
          activeTab={state.activeTab}
          draft={state.draft}
          update={state.update}
          copy={copy}
          timeZoneOptions={state.timeZoneOptions}
        />
      )}
      templateMenuOpen={state.templateMenuOpen}
      hasTemplate={state.hasTemplate}
      onToggleTemplateMenu={() => state.setTemplateMenuOpen((value) => !value)}
      onResetToDefault={state.resetToDefault}
      onLoadTemplate={state.loadTemplate}
      onSaveTemplate={state.saveTemplate}
      onClose={state.close}
      onApply={state.apply}
      copy={copy}
    />
  );
}
