"use client";

import { useStore } from "jotai";
import { drawingCommandManager } from "@/components/chart/drawing/history/CommandManager";
import {
  chartSettingsAtom,
  saveChartSettingsAtom,
  type ChartChartStyle,
} from "@/store/chartSettingsStore";

export function useChartStyleHistory() {
  const store = useStore();

  return (style: ChartChartStyle) => {
    const previous = store.get(chartSettingsAtom).symbol.style;
    if (previous === style) return;

    const apply = (next: ChartChartStyle) => {
      const settings = store.get(chartSettingsAtom);
      store.set(saveChartSettingsAtom, {
        ...settings,
        symbol: { ...settings.symbol, style: next },
      });
    };

    drawingCommandManager.execute({
      label: "Change Chart Style",
      execute: () => apply(style),
      undo: () => apply(previous),
    });
  };
}
