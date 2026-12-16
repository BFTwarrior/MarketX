"use client";

import { useLayoutEffect, useMemo } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { activeChartSlotAtom } from "@/store/replayLayoutStore";
import { chartStatusPreviewAtom, dayChangeAvailableAtom } from "../chartStatus";
import { settingsTimeZones } from "./settingsTimeZones";
import type { IChartApi } from "lightweight-charts";
import type { MarketQuote, MarketSymbol } from "@/types";
import { symbolSettingsKind } from "./symbolSettings";
import { useI18n } from "@/hooks/useI18n";
import { chartSettingsCopy } from "./chartSettingsCopy";
import { ChartSettingsDialogShell } from "./ChartSettingsDialogShell";
import { ChartSettingsTabContent } from "./ChartSettingsTabContent";
import { useChartSettingsDialogState } from "./useChartSettingsDialogState";

type DialogProps = {
  chart?: IChartApi | null;
  market?: MarketSymbol;
  symbol: string;
  quote?: MarketQuote;
};

export function ChartSettingsDialog({ chart, market, symbol, quote }: DialogProps) {
  const { language } = useI18n();
  const copy = (text: string) => chartSettingsCopy(language, text);
  const state = useChartSettingsDialogState();
  const slot = useAtomValue(activeChartSlotAtom);
  const hasDayChange = useAtomValue(dayChangeAvailableAtom)[slot];
  const preview = useSetAtom(chartStatusPreviewAtom);
  useLayoutEffect(() => {
    if (!state.open) return;
    preview(state.draft);
    return () => { preview(null); };
  }, [preview, state.open, state.draft]);

  const timeZoneOptions = useMemo(
    () => state.open ? settingsTimeZones(language, state.draft.scales.timeZone) : [],
    [language, state.open, state.draft.scales.timeZone],
  );
  if (!state.open) return null;

  return (
    <ChartSettingsDialogShell
      activeTab={state.activeTab}
      setActiveTab={state.setActiveTab}
      content={(
        <ChartSettingsTabContent
          chart={chart}
          hasDayChange={hasDayChange}
          quote={quote}
          kind={symbolSettingsKind(market, symbol)}
          activeTab={state.activeTab}
          draft={state.draft}
          update={state.update}
          copy={copy}
          timeZoneOptions={timeZoneOptions}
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
