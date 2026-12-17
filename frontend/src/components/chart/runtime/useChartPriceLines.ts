"use client";

import { useLayoutEffect } from "react";
import type { IPriceLine } from "lightweight-charts";
import type { ChartSettings } from "@/store/chartSettingsModel";
import type { Candle, MarketQuote } from "@/types";
import { chartColors } from "../chartTheme";
import { currentPriceMarkerIsUp } from "../chartVisualProfile";
import { readPriceScaleWidth, type CurrentPriceMarkerState } from "../priceChartModel";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

export type ChartPriceLinesOptions = {
  ready: boolean;
  theme: "light" | "dark";
  chartSettings: ChartSettings;
  lastQuote: MarketQuote | undefined;
  candles: Candle[];
  countdown: string | null;
  version: number;
  setPriceMarker: (marker: CurrentPriceMarkerState | null) => void;
};

function useCurrentPriceTagState(runtime: ChartRuntimeRefs, options: ChartPriceLinesOptions) {
  const {
    chart: chartRef,
    candleSeries: candleSeriesRef,
    container: containerRef,
    renderedLatestCandle: renderedLatestCandleRef,
  } = runtime;
  const { ready, theme, chartSettings, candles, countdown, version, setPriceMarker } = options;

  // ---- Current-price tag state ----
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const container = containerRef.current;
    if (!chart || !series || !container || !ready) return;
    if (!chartSettings.scales.currentPriceMarkerVisible) {
      setPriceMarker(null);
      return;
    }
    // The tag and LWC's last-price line must share the series value. The quote
    // stream can arrive before/after candle updates and is not this source.
    const last = renderedLatestCandleRef.current ?? candles[candles.length - 1];
    const price = last?.close;
    if (price == null) {
      setPriceMarker(null);
      return;
    }

    const coordinate = series.priceToCoordinate(price);
    if (coordinate == null) {
      setPriceMarker(null);
      return;
    }
    const up = currentPriceMarkerIsUp(price, last?.open);
    const colors = chartColors(theme);
    const markerColor = up ? colors.bull : colors.bear;
    const priceScalePosition = chartSettings.scales.axisPosition === "left" ? "left" : "right";
    const priceScaleWidth = readPriceScaleWidth(chart, priceScalePosition);
    if (!Number.isFinite(priceScaleWidth) || priceScaleWidth <= 0) {
      setPriceMarker(null);
      return;
    }
    const visibleCountdown = chartSettings.scales.barCountdownVisible ? countdown : null;
    setPriceMarker({
      price,
      color: markerColor,
      countdown: visibleCountdown,
      priceScaleWidth,
      priceScalePosition,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    candles,
    chartSettings.scales.axisPosition,
    chartSettings.scales.barCountdownVisible,
    chartSettings.scales.currentPriceMarkerVisible,
    countdown,
    ready,
    theme,
    version,
  ]);
}

function useReferencePriceLines(runtime: ChartRuntimeRefs, options: ChartPriceLinesOptions) {
  const { candleSeries: candleSeriesRef } = runtime;
  const { ready, chartSettings, lastQuote, version } = options;

  // ---- Previous-close / high / low / bid / ask lines ----
  useLayoutEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || !ready) return;
    const lines: IPriceLine[] = [];
    const addLine = (
      price: number | undefined,
      title: string,
      color: string,
      visible: boolean,
      axisLabelVisible: boolean,
    ) => {
      if (price == null || !Number.isFinite(price) || (!visible && !axisLabelVisible)) return;
      lines.push(series.createPriceLine({
        price,
        title,
        color,
        lineWidth: 1,
        lineStyle: 2,
        lineVisible: visible,
        axisLabelVisible,
      }));
    };
    addLine(
      lastQuote?.prevClose,
      "Prev close",
      "#787b86",
      chartSettings.scales.previousCloseLineVisible,
      chartSettings.scales.previousCloseLabelVisible,
    );
    const showHighLowLabels = chartSettings.scales.highLowMode !== "hidden";
    addLine(
      lastQuote?.high,
      "High",
      chartSettings.scales.highLowColors.up,
      chartSettings.scales.highLowLineVisible,
      showHighLowLabels,
    );
    addLine(
      lastQuote?.low,
      "Low",
      chartSettings.scales.highLowColors.down,
      chartSettings.scales.highLowLineVisible,
      showHighLowLabels,
    );
    const showBidAskLabels = chartSettings.scales.bidAskMode !== "hidden";
    addLine(
      lastQuote?.bid,
      "Bid",
      chartSettings.scales.bidAskColors.up,
      chartSettings.scales.bidAskLineVisible,
      showBidAskLabels,
    );
    addLine(
      lastQuote?.ask,
      "Ask",
      chartSettings.scales.bidAskColors.down,
      chartSettings.scales.bidAskLineVisible,
      showBidAskLabels,
    );
    return () => lines.forEach((line) => series.removePriceLine(line));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chartSettings.scales.bidAskLineVisible,
    chartSettings.scales.bidAskMode,
    chartSettings.scales.bidAskColors,
    chartSettings.scales.highLowColors,
    chartSettings.scales.highLowLineVisible,
    chartSettings.scales.highLowMode,
    chartSettings.scales.previousCloseLabelVisible,
    chartSettings.scales.previousCloseLineVisible,
    lastQuote?.ask,
    lastQuote?.bid,
    lastQuote?.high,
    lastQuote?.low,
    lastQuote?.prevClose,
    ready,
    version,
  ]);
}

export function useChartPriceLines(runtime: ChartRuntimeRefs, options: ChartPriceLinesOptions) {
  useCurrentPriceTagState(runtime, options);
  useReferencePriceLines(runtime, options);
}
