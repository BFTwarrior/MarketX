"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BaselineSeries,
  HistogramSeries,
  LineSeries,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import {
  BandFillSeries,
  type BandFillData,
  type BandFillSeriesOptions,
} from "./customSeries/bandFillSeries";
import type { Candle, IndicatorConfig } from "@/types";
import type { ChartSettings } from "@/store/chartSettingsModel";
import {
  computeIndicator,
  ensureIndicatorRuntimeResult,
  retainIndicatorRuntimeScopes,
  subscribeIndicatorRuntimeCache,
} from "@/services/indicatorRuntimeCache";
import { computeCachedIndicator } from "@/services/indicatorComputationCache";
import { indicatorResultValueText } from "@/services/indicatorStyle";
import {
  indicatorSeriesDataForCandles,
  indicatorSeriesDataThroughCutoff,
} from "@/services/indicatorSeriesProjection";
import {
  replayCutoffFromVisibleThrough,
  resolveIndicatorRuntimeScopeSnapshot,
  type IndicatorRuntimeContext,
} from "@/services/indicatorRuntimePolicy";
import {
  resolveIndicatorSeriesWritePlan,
  shouldInitializeIndicatorPaneAutoScale,
} from "@/services/indicatorSeriesWritePlan";
import {
  indicatorPointsInViewport,
  type CandleViewport,
} from "@/services/candleViewport";
import {
  incrementChartPerformanceCounter,
  measureChartPerformance,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import {
  INDICATOR_PANE_HEIGHT,
  indicatorSeriesPriceFormatOptions,
  panePriceScaleOptions,
  volumeScaleCeiling,
} from "../chartVisualProfile";
import { attachSeriesToPriceScale } from "../chartPriceScaleSide";
import {
  indicatorSeriesAutoscaleOptions,
  indicatorStructureSignature,
  indicatorStyleSignature,
  type IndicatorSeriesApi,
} from "../priceChartModel";
import type { IndicatorMagnetPoint } from "../drawing/interaction/OhlcMagnetSnap";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

export type ChartIndicatorsOptions = {
  ready: boolean;
  theme: "light" | "dark";
  chartSettings: ChartSettings;
  indicators: IndicatorConfig[];
  candles: Candle[];
  indicatorRuntimeContext: IndicatorRuntimeContext;
  mainPriceScaleSide: "left" | "right";
  indicatorViewport: CandleViewport | null;
  derivedDataEnabled: boolean;
  crosshairTime?: number | null;
  symbolPrecision?: number;
  setVersion: (updater: (value: number) => number) => void;
};

/**
 * The whole indicator domain for one chart: which configs are overlays vs panes,
 * their computed results, the runtime cache subscription, the pane layout, and
 * the series create/style/write cycle.
 *
 * This is one hook rather than five because all of it mutates the *same*
 * bookkeeping maps (`indSeries` / `indStructure` / `indStyle` / `indData` /
 * `indVolumeCeiling`). Splitting those writers apart is exactly how a stale map
 * entry turns into a leaked series or a pane that never re-scales.
 *
 * Returns the derived view data the component needs for its legends and for the
 * drawing magnet.
 */
export function useChartIndicators(
  runtime: ChartRuntimeRefs,
  options: ChartIndicatorsOptions,
) {
  const {
    chart: chartRef,
    candleSeries: candleSeriesRef,
    candles: candlesRef,
    indSeries: indSeriesRef,
    indStructure: indStructureRef,
    indStyle: indStyleRef,
    indData: indDataRef,
    indVolumeCeiling: indVolumeCeilingRef,
    paneLayoutSignature: paneLayoutSignatureRef,
    visibleLogicalRange: visibleLogicalRangeRef,
  } = runtime;
  const {
    ready,
    theme,
    chartSettings,
    indicators,
    candles,
    indicatorRuntimeContext,
    mainPriceScaleSide,
    indicatorViewport,
    derivedDataEnabled,
    crosshairTime,
    symbolPrecision,
    setVersion,
  } = options;

  const [pineRuntimeVersion, setPineRuntimeVersion] = useState(0);

  // ---- Config partitioning ----
  const overlayIndicators = useMemo(
    () => indicators.filter((i) => i.visible !== false && !i.separatePane),
    [indicators],
  );
  const paneIndicators = useMemo(() => indicators.filter((i) => i.separatePane), [indicators]);
  const visiblePaneIndicators = useMemo(
    () => paneIndicators.filter((i) => i.visible !== false),
    [paneIndicators],
  );
  const paneLayoutSignature = useMemo(
    () => paneIndicators.map((item) => item.id).join("|"),
    [paneIndicators],
  );
  const overlayLegendIndicators = useMemo(
    () => indicators.filter((i) => !i.separatePane),
    [indicators],
  );

  // ---- Runtime scope retention ----
  const activeIndicatorRuntimeScopeSnapshotRef = useRef<
    ReturnType<typeof resolveIndicatorRuntimeScopeSnapshot> | undefined
  >(undefined);
  const activeIndicatorRuntimeScopeSnapshot = resolveIndicatorRuntimeScopeSnapshot(
    [...overlayIndicators, ...visiblePaneIndicators],
    indicatorRuntimeContext,
    activeIndicatorRuntimeScopeSnapshotRef.current,
  );
  activeIndicatorRuntimeScopeSnapshotRef.current = activeIndicatorRuntimeScopeSnapshot;
  const activeIndicatorRuntimeScopes = activeIndicatorRuntimeScopeSnapshot.scopes;
  useEffect(
    () => retainIndicatorRuntimeScopes(activeIndicatorRuntimeScopes),
    [activeIndicatorRuntimeScopes],
  );
  useEffect(() => {
    const onRuntimeUpdate = (scope?: string) => {
      if (
        scope == null ||
        activeIndicatorRuntimeScopeSnapshotRef.current?.scopes.has(scope)
      ) {
        setPineRuntimeVersion((value) => value + 1);
      }
    };
    return subscribeIndicatorRuntimeCache(onRuntimeUpdate);
  }, []);

  useEffect(() => {
    [...overlayIndicators, ...visiblePaneIndicators].forEach((cfg) => {
      ensureIndicatorRuntimeResult(cfg, candles, indicatorRuntimeContext);
    });
  }, [
    overlayIndicators,
    visiblePaneIndicators,
    candles,
    indicatorRuntimeContext,
    pineRuntimeVersion,
  ]);

  // ---- Computation ----
  const overlayResults = useMemo(() => {
    void pineRuntimeVersion;
    return overlayIndicators.map((cfg) => ({
      cfg,
      result: derivedDataEnabled
        ? computeCachedIndicator(cfg, candles, indicatorRuntimeContext, pineRuntimeVersion)
        : computeIndicator(cfg, candles, indicatorRuntimeContext),
    }));
  }, [overlayIndicators, candles, indicatorRuntimeContext, derivedDataEnabled, pineRuntimeVersion]);
  const paneResults = useMemo(() => {
    void pineRuntimeVersion;
    return visiblePaneIndicators.map((cfg) => ({
      cfg,
      result: derivedDataEnabled
        ? computeCachedIndicator(cfg, candles, indicatorRuntimeContext, pineRuntimeVersion)
        : computeIndicator(cfg, candles, indicatorRuntimeContext),
    }));
  }, [visiblePaneIndicators, candles, indicatorRuntimeContext, derivedDataEnabled, pineRuntimeVersion]);
  const chartIndicatorResults = useMemo(
    () => [...overlayResults, ...paneResults],
    [overlayResults, paneResults],
  );
  const indicatorMagnetPoints = useMemo<IndicatorMagnetPoint[]>(
    () =>
      overlayResults.flatMap(({ cfg, result }) =>
        result.series.flatMap((series) =>
          series.data.flatMap((point) =>
            Number.isFinite(point.time) &&
            Number.isFinite(point.value) &&
            (indicatorRuntimeContext.replayCutoff == null ||
              point.time <= indicatorRuntimeContext.replayCutoff)
              ? [
                  {
                    time: point.time,
                    value: point.value,
                    sourceId: cfg.id,
                    seriesKey: series.key,
                  },
                ]
              : [],
          ),
        ),
      ),
    [indicatorRuntimeContext.replayCutoff, overlayResults],
  );
  const overlayLegendValueText = useMemo(
    () =>
      Object.fromEntries(
        overlayResults.map(({ cfg, result }) => [
          cfg.id,
          indicatorResultValueText(result, crosshairTime, symbolPrecision),
        ]),
      ),
    [crosshairTime, overlayResults, symbolPrecision],
  );
  const paneLegendValueText = useMemo(
    () =>
      Object.fromEntries(
        paneResults.map(({ cfg, result }) => [
          cfg.id,
          indicatorResultValueText(result, crosshairTime, symbolPrecision),
        ]),
      ),
    [crosshairTime, paneResults, symbolPrecision],
  );

  // ---- Series create / style / write ----
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;
    const store = indSeriesRef.current;

    // Pane structure changed: rebuild panes and drop every series.
    if (paneLayoutSignatureRef.current !== paneLayoutSignature) {
      for (const series of store.values()) {
        series.forEach((item) => chart.removeSeries(item));
      }
      store.clear();
      indStructureRef.current.clear();
      indStyleRef.current.clear();
      indDataRef.current.clear();
      indVolumeCeilingRef.current.clear();
      while (chart.panes().length > 1) {
        chart.removePane(chart.panes().length - 1);
      }
      paneIndicators.forEach(() => chart.addPane(true));
      chart
        .panes()
        .slice(1)
        .forEach((pane) => {
          pane.setPreserveEmptyPane(true);
          pane.setHeight(INDICATOR_PANE_HEIGHT);
        });
      paneLayoutSignatureRef.current = paneLayoutSignature;
      setVersion((value) => value + 1);
    }
    chart
      .panes()
      .slice(1)
      .forEach((pane, index) => {
        pane.setPreserveEmptyPane(true);
        chart.priceScale("right", index + 1).applyOptions(panePriceScaleOptions(theme));
      });

    const activeIds = new Set(chartIndicatorResults.map((item) => item.cfg.id));

    // Remove series for indicators no longer present.
    for (const [id, series] of store) {
      if (!activeIds.has(id)) {
        series.forEach((s) => chart.removeSeries(s));
        store.delete(id);
        indStructureRef.current.delete(id);
        for (const key of [...indStyleRef.current.keys()]) {
          if (key.startsWith(`${id}:`)) indStyleRef.current.delete(key);
        }
        for (const key of [...indDataRef.current.keys()]) {
          if (key.startsWith(`${id}:`)) indDataRef.current.delete(key);
        }
        for (const key of [...indVolumeCeilingRef.current.keys()]) {
          if (key.startsWith(`${id}:`)) indVolumeCeilingRef.current.delete(key);
        }
      }
    }

    for (const { cfg, result } of chartIndicatorResults) {
      let series = store.get(cfg.id);
      const paneIndex = cfg.separatePane
        ? paneIndicators.findIndex((item) => item.id === cfg.id) + 1
        : 0;
      const structureSignature = `${paneIndex}:${indicatorStructureSignature(result.series)}`;
      const structureChanged = indStructureRef.current.get(cfg.id) !== structureSignature;
      if (!series || structureChanged) {
        incrementChartPerformanceCounter("series.indicator.created", result.series.length);
        series?.forEach((s) => chart.removeSeries(s));
        series = result.series.map((s, seriesIndex): IndicatorSeriesApi => {
          const cacheKey = `${cfg.id}:${seriesIndex}`;
          const presentationOptions = {
            ...indicatorSeriesPriceFormatOptions(s),
            ...indicatorSeriesAutoscaleOptions(s, () => indVolumeCeilingRef.current.get(cacheKey)),
          };
          if (s.type === "bandFill") {
            return chart.addCustomSeries(
              new BandFillSeries(),
              {
                color: s.color,
                title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                lastValueVisible: false,
                priceLineVisible: false,
                baseLineVisible: false,
                ...presentationOptions,
              },
              paneIndex,
            );
          } else if (s.type === "baselineFill") {
            return chart.addSeries(
              BaselineSeries,
              {
                baseValue: { type: "price", price: s.baseValue ?? 0 },
                topFillColor1: s.color,
                topFillColor2: s.color,
                topLineColor: "rgba(0, 0, 0, 0)",
                bottomFillColor1: s.fillBelowBase ? s.color : "rgba(0, 0, 0, 0)",
                bottomFillColor2: s.fillBelowBase ? s.color : "rgba(0, 0, 0, 0)",
                bottomLineColor: "rgba(0, 0, 0, 0)",
                lineVisible: s.lineVisible ?? false,
                priceLineVisible: false,
                title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                lastValueVisible:
                  chartSettings.scales.indicatorValuesVisible &&
                  (s.lastValueVisible ?? cfg.separatePane),
                ...presentationOptions,
              },
              paneIndex,
            );
          }
          return s.type === "histogram"
            ? chart.addSeries(
                HistogramSeries,
                {
                  color: s.color,
                  priceLineVisible: false,
                  title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                  lastValueVisible:
                    chartSettings.scales.indicatorValuesVisible &&
                    (s.lastValueVisible ?? cfg.separatePane),
                  ...presentationOptions,
                },
                paneIndex,
              )
            : chart.addSeries(
                LineSeries,
                {
                  color: s.color,
                  lineWidth: s.lineWidth ?? 2,
                  lineStyle: s.lineStyle ?? 0,
                  priceLineVisible: false,
                  title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                  lastValueVisible:
                    chartSettings.scales.indicatorValuesVisible &&
                    (s.lastValueVisible ?? cfg.separatePane),
                  crosshairMarkerVisible: cfg.separatePane,
                  ...presentationOptions,
                },
                paneIndex,
              );
        });
        store.set(cfg.id, series);
        indStructureRef.current.set(cfg.id, structureSignature);
        // Overlay series share the main pane, so they follow the axis side too.
        // `applyOptions` is a no-op when the id already matches.
        if (paneIndex === 0) {
          series.forEach((s) => attachSeriesToPriceScale(s, mainPriceScaleSide));
        }
        for (const key of [...indStyleRef.current.keys()]) {
          if (key.startsWith(`${cfg.id}:`)) indStyleRef.current.delete(key);
        }
        for (const key of [...indDataRef.current.keys()]) {
          if (key.startsWith(`${cfg.id}:`)) indDataRef.current.delete(key);
        }
        for (const key of [...indVolumeCeilingRef.current.keys()]) {
          if (key.startsWith(`${cfg.id}:`)) indVolumeCeilingRef.current.delete(key);
        }
      }
      result.series.forEach((s, idx) => {
        const cacheKey = `${cfg.id}:${idx}`;
        const styleSignature = `${indicatorStyleSignature(s)}:${chartSettings.scales.indicatorNamesVisible}:${chartSettings.scales.indicatorValuesVisible}`;
        if (!structureChanged && indStyleRef.current.get(cacheKey) !== styleSignature) {
          incrementChartPerformanceCounter("series.indicator.applyOptions.calls");
          const presentationOptions = {
            ...indicatorSeriesPriceFormatOptions(s),
            ...indicatorSeriesAutoscaleOptions(s, () => indVolumeCeilingRef.current.get(cacheKey)),
          };
          if (s.type === "bandFill") {
            series![idx].applyOptions({
              color: s.color,
              title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
              lastValueVisible: false,
              ...presentationOptions,
            });
          } else if (s.type === "baselineFill") {
            series![idx].applyOptions({
              baseValue: { type: "price", price: s.baseValue ?? 0 },
              topFillColor1: s.color,
              topFillColor2: s.color,
              bottomFillColor1: s.fillBelowBase ? s.color : "rgba(0, 0, 0, 0)",
              bottomFillColor2: s.fillBelowBase ? s.color : "rgba(0, 0, 0, 0)",
              lineVisible: s.lineVisible ?? false,
              title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
              lastValueVisible:
                chartSettings.scales.indicatorValuesVisible &&
                (s.lastValueVisible ?? cfg.separatePane),
              ...presentationOptions,
            });
          } else {
            series![idx].applyOptions({
              color: s.color,
              ...(s.type === "histogram"
                ? {
                    title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                    lastValueVisible:
                      chartSettings.scales.indicatorValuesVisible &&
                      (s.lastValueVisible ?? cfg.separatePane),
                    ...presentationOptions,
                  }
                : {
                    lineWidth: s.lineWidth ?? 2,
                    lineStyle: s.lineStyle ?? 0,
                    title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
                    lastValueVisible:
                      chartSettings.scales.indicatorValuesVisible &&
                      (s.lastValueVisible ?? cfg.separatePane),
                    ...presentationOptions,
                  }),
            });
          }
        } else if (!structureChanged) {
          incrementChartPerformanceCounter("series.indicator.applyOptions.skipped");
        }
        indStyleRef.current.set(cacheKey, styleSignature);
        const projected = measureChartPerformance(
          "indicator.projection",
          () => {
            const source = indicatorSeriesDataThroughCutoff(
              indicatorSeriesDataForCandles(s, candles, visibleLogicalRangeRef.current),
              indicatorRuntimeContext.replayCutoff,
              s.type !== "histogram",
            );
            const windowed =
              s.extendToVisibleRange || !derivedDataEnabled
                ? source
                : indicatorPointsInViewport(source, candles, indicatorViewport);
            incrementChartPerformanceCounter(
              "indicator.viewport.pointsAvoided",
              Math.max(0, source.length - windowed.length),
            );
            return windowed.map((p) => ({
              time: p.time as UTCTimestamp,
              value: p.value,
              ...(p.lowerValue != null ? { lowerValue: p.lowerValue } : {}),
              ...(p.color ? { color: p.color } : {}),
            }));
          },
          { candles: candles.length, indicator: cfg.type },
        );
        const previous = indDataRef.current.get(cacheKey) ?? [];
        const plan = resolveIndicatorSeriesWritePlan(previous, projected);
        const initializePaneAutoScale =
          cfg.separatePane && shouldInitializeIndicatorPaneAutoScale(previous, projected);
        const ceiling =
          s.type === "histogram" && s.valueFormat === "volume"
            ? volumeScaleCeiling(projected)
            : undefined;
        if (ceiling == null) indVolumeCeilingRef.current.delete(cacheKey);
        else indVolumeCeilingRef.current.set(cacheKey, ceiling);
        // Autoscale providers read the same projected snapshot synchronously
        // when Lightweight Charts processes the following series write.
        indDataRef.current.set(cacheKey, projected);
        if (s.type === "bandFill") {
          const customSeries = series![idx] as ISeriesApi<
            "Custom",
            Time,
            BandFillData | WhitespaceData<Time>,
            BandFillSeriesOptions
          >;
          const bandPoints: BandFillData[] = projected.map((p) => ({
            time: p.time,
            value: p.value,
            lowerValue: p.lowerValue ?? p.value,
          }));
          if (plan === "replace") {
            measureChartSeriesWrite("indicator", "setData", bandPoints.length, () =>
              customSeries.setData(bandPoints),
            );
          } else if (plan === "append" || plan === "update-latest") {
            const latest = bandPoints.at(-1);
            if (latest) {
              measureChartSeriesWrite("indicator", "update", 1, () => customSeries.update(latest));
            }
          } else {
            incrementChartPerformanceCounter("series.indicator.skipped");
          }
        } else {
          const scalarSeries = series![idx] as Exclude<
            IndicatorSeriesApi,
            ISeriesApi<"Custom", Time, BandFillData | WhitespaceData<Time>, BandFillSeriesOptions>
          >;
          if (plan === "replace") {
            measureChartSeriesWrite("indicator", "setData", projected.length, () =>
              scalarSeries.setData(projected),
            );
          } else if (plan === "append" || plan === "update-latest") {
            const latest = projected.at(-1);
            if (latest) {
              measureChartSeriesWrite("indicator", "update", 1, () => scalarSeries.update(latest));
            }
          } else {
            incrementChartPerformanceCounter("series.indicator.skipped");
          }
        }
        if (initializePaneAutoScale) {
          chart.priceScale("right", paneIndex).setAutoScale(true);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    candles,
    indicatorViewport,
    chartIndicatorResults,
    chartSettings.scales.indicatorNamesVisible,
    chartSettings.scales.indicatorValuesVisible,
    mainPriceScaleSide,
    indicatorRuntimeContext.replayCutoff,
    derivedDataEnabled,
    paneLayoutSignature,
    paneIndicators,
    ready,
    theme,
  ]);

  return {
    overlayIndicators,
    paneIndicators,
    overlayLegendIndicators,
    overlayResults,
    paneResults,
    chartIndicatorResults,
    indicatorMagnetPoints,
    overlayLegendValueText,
    paneLegendValueText,
    paneLayoutSignature,
    pineRuntimeVersion,
  };
}
