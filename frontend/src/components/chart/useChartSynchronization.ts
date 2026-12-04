"use client";

import { useEffect, useRef } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import { useAtomValue } from "jotai";
import type { Candle } from "@/types";
import {
  chartLayoutPresetAtom,
  chartSyncOptionsAtom,
  activeChartSlotAtom,
  visibleChartSlots,
} from "@/store/replayLayoutStore";
import { attachChartSyncRuntime } from "./chartSyncRuntime";

export function useChartSynchronization(input: {
  chart: IChartApi | null;
  series: ISeriesApi<"Candlestick"> | null;
  container: HTMLElement | null;
  candles: readonly Candle[];
  slot: number;
  ready: boolean;
}) {
  const { chart, series, container, candles, slot, ready } = input;
  const options = useAtomValue(chartSyncOptionsAtom);
  const preset = useAtomValue(chartLayoutPresetAtom);
  const activeSlot = useAtomValue(activeChartSlotAtom);
  const sourceEnabledRef = useRef(activeSlot === slot);
  sourceEnabledRef.current = activeSlot === slot;
  const timestampsRef = useRef<number[]>([]);
  timestampsRef.current = candles.map((candle) => candle.time);

  useEffect(() => {
    if (!ready || !chart || !series) return;
    return attachChartSyncRuntime({
      chart,
      series,
      container,
      getTimestamps: () => timestampsRef.current,
      slot,
      visible: visibleChartSlots(preset).includes(slot),
      // Keep listeners attached to the persistent chart. Their source role is
      // read from the latest active slot at event time, so activating a pane
      // does not need to tear down and republish a synthetic crosshair clear.
      interactive: true,
      isActiveSource: () => sourceEnabledRef.current,
      options,
    });
  }, [chart, container, options, preset, ready, series, slot]);

  useEffect(() => {
    if (!options.crosshair && chart) chart.clearCrosshairPosition();
  }, [chart, options.crosshair]);
}
