import {
  BaselineSeries,
  HistogramSeries,
  LineSeries,
  type IChartApi,
} from "lightweight-charts";
import type { IndicatorConfig, IndicatorResult } from "@/types";
import { incrementChartPerformanceCounter } from "@/services/chartPerformanceProbe";
import type { ChartIndicatorsOptions } from "./useChartIndicators";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import {
  BandFillSeries,
} from "./customSeries/bandFillSeries";
import {
  indicatorSeriesAutoscaleOptions,
  indicatorStructureSignature,
  type IndicatorSeriesApi,
} from "../priceChartModel";
import { INDICATOR_PANE_HEIGHT, indicatorSeriesPriceFormatOptions, panePriceScaleOptions } from "../chartVisualProfile";
import { attachSeriesToPriceScale } from "../chartPriceScaleSide";

export type ChartIndicatorResultEntry = {
  cfg: IndicatorConfig;
  result: IndicatorResult;
};

export type IndicatorSeriesLifecycleState = {
  series: IndicatorSeriesApi[];
  paneIndex: number;
  structureChanged: boolean;
};

type IndicatorSeriesStores = Pick<
  ChartRuntimeRefs,
  "indSeries" | "indStructure" | "indStyle" | "indData" | "indVolumeCeiling" | "paneLayoutSignature"
>;

function clearIndicatorCaches(indicatorId: string, runtime: IndicatorSeriesStores) {
  for (const key of [...runtime.indStyle.current.keys()]) {
    if (key.startsWith(`${indicatorId}:`)) runtime.indStyle.current.delete(key);
  }
  for (const key of [...runtime.indData.current.keys()]) {
    if (key.startsWith(`${indicatorId}:`)) runtime.indData.current.delete(key);
  }
  for (const key of [...runtime.indVolumeCeiling.current.keys()]) {
    if (key.startsWith(`${indicatorId}:`)) runtime.indVolumeCeiling.current.delete(key);
  }
}

export function reconcileIndicatorPanes(
  chart: IChartApi,
  runtime: IndicatorSeriesStores,
  paneLayoutSignature: string,
  paneIndicators: IndicatorConfig[],
  theme: ChartIndicatorsOptions["theme"],
  setVersion: ChartIndicatorsOptions["setVersion"],
) {
  if (runtime.paneLayoutSignature.current !== paneLayoutSignature) {
    for (const series of runtime.indSeries.current.values()) {
      series.forEach((item) => chart.removeSeries(item));
    }
    runtime.indSeries.current.clear();
    runtime.indStructure.current.clear();
    runtime.indStyle.current.clear();
    runtime.indData.current.clear();
    runtime.indVolumeCeiling.current.clear();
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
    runtime.paneLayoutSignature.current = paneLayoutSignature;
    setVersion((value) => value + 1);
  }
  chart
    .panes()
    .slice(1)
    .forEach((pane, index) => {
      pane.setPreserveEmptyPane(true);
      chart.priceScale("right", index + 1).applyOptions(panePriceScaleOptions(theme));
    });
}

export function removeInactiveIndicatorSeries(
  chart: IChartApi,
  runtime: IndicatorSeriesStores,
  activeIds: Set<string>,
) {
  for (const [id, series] of runtime.indSeries.current) {
    if (!activeIds.has(id)) {
      series.forEach((item) => chart.removeSeries(item));
      runtime.indSeries.current.delete(id);
      runtime.indStructure.current.delete(id);
      clearIndicatorCaches(id, runtime);
    }
  }
}

function createIndicatorSeries(
  chart: IChartApi,
  entry: ChartIndicatorResultEntry,
  paneIndex: number,
  chartSettings: ChartIndicatorsOptions["chartSettings"],
  runtime: ChartRuntimeRefs,
): IndicatorSeriesApi[] {
  const { cfg, result } = entry;
  return result.series.map((series, seriesIndex): IndicatorSeriesApi => {
    const cacheKey = `${cfg.id}:${seriesIndex}`;
    const presentationOptions = {
      ...indicatorSeriesPriceFormatOptions(series),
      ...indicatorSeriesAutoscaleOptions(series, () => runtime.indVolumeCeiling.current.get(cacheKey)),
    };
    if (series.type === "bandFill") {
      return chart.addCustomSeries(
        new BandFillSeries(),
        {
          color: series.color,
          title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
          lastValueVisible: false,
          priceLineVisible: false,
          baseLineVisible: false,
          ...presentationOptions,
        },
        paneIndex,
      );
    }
    if (series.type === "baselineFill") {
      return chart.addSeries(
        BaselineSeries,
        {
          baseValue: { type: "price", price: series.baseValue ?? 0 },
          topFillColor1: series.color,
          topFillColor2: series.color,
          topLineColor: "rgba(0, 0, 0, 0)",
          bottomFillColor1: series.fillBelowBase ? series.color : "rgba(0, 0, 0, 0)",
          bottomFillColor2: series.fillBelowBase ? series.color : "rgba(0, 0, 0, 0)",
          bottomLineColor: "rgba(0, 0, 0, 0)",
          lineVisible: series.lineVisible ?? false,
          priceLineVisible: false,
          title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
          lastValueVisible:
            chartSettings.scales.indicatorValuesVisible &&
            (series.lastValueVisible ?? cfg.separatePane),
          ...presentationOptions,
        },
        paneIndex,
      );
    }
    if (series.type === "histogram") {
      return chart.addSeries(
        HistogramSeries,
        {
          color: series.color,
          priceLineVisible: false,
          title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
          lastValueVisible:
            chartSettings.scales.indicatorValuesVisible &&
            (series.lastValueVisible ?? cfg.separatePane),
          ...presentationOptions,
        },
        paneIndex,
      );
    }
    return chart.addSeries(
      LineSeries,
      {
        color: series.color,
        lineWidth: series.lineWidth ?? 2,
        lineStyle: series.lineStyle ?? 0,
        priceLineVisible: false,
        title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
        lastValueVisible:
          chartSettings.scales.indicatorValuesVisible &&
          (series.lastValueVisible ?? cfg.separatePane),
        crosshairMarkerVisible: cfg.separatePane,
        ...presentationOptions,
      },
      paneIndex,
    );
  });
}

export function prepareIndicatorSeriesEntry(
  chart: IChartApi,
  runtime: ChartRuntimeRefs,
  entry: ChartIndicatorResultEntry,
  paneIndicators: IndicatorConfig[],
  chartSettings: ChartIndicatorsOptions["chartSettings"],
  mainPriceScaleSide: ChartIndicatorsOptions["mainPriceScaleSide"],
): IndicatorSeriesLifecycleState {
  const { cfg, result } = entry;
  const store = runtime.indSeries.current;
  let series = store.get(cfg.id);
  const paneIndex = cfg.separatePane
    ? paneIndicators.findIndex((item) => item.id === cfg.id) + 1
    : 0;
  const structureSignature = `${paneIndex}:${indicatorStructureSignature(result.series)}`;
  const structureChanged = runtime.indStructure.current.get(cfg.id) !== structureSignature;
  if (!series || structureChanged) {
    incrementChartPerformanceCounter("series.indicator.created", result.series.length);
    series?.forEach((item) => chart.removeSeries(item));
    series = createIndicatorSeries(chart, entry, paneIndex, chartSettings, runtime);
    store.set(cfg.id, series);
    runtime.indStructure.current.set(cfg.id, structureSignature);
    if (paneIndex === 0) {
      series.forEach((item) => attachSeriesToPriceScale(item, mainPriceScaleSide));
    }
    clearIndicatorCaches(cfg.id, runtime);
  }
  return { series: series!, paneIndex, structureChanged };
}
