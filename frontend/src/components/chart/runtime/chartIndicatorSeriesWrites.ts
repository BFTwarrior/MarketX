import {
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import type { Candle, IndicatorConfig, IndicatorResult } from "@/types";
import type { ChartIndicatorsOptions } from "./useChartIndicators";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { IndicatorSeriesLifecycleState } from "./chartIndicatorSeriesLifecycle";
import { indicatorPointsInViewport, type CandleViewport } from "@/services/candleViewport";
import {
  indicatorSeriesAutoscaleOptions,
  indicatorStyleSignature,
  type IndicatorSeriesApi,
} from "../priceChartModel";
import {
  incrementChartPerformanceCounter,
  measureChartPerformance,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import {
  indicatorSeriesDataForCandles,
  indicatorSeriesDataThroughCutoff,
} from "@/services/indicatorSeriesProjection";
import {
  resolveIndicatorSeriesWritePlan,
  shouldInitializeIndicatorPaneAutoScale,
} from "@/services/indicatorSeriesWritePlan";
import { indicatorSeriesPriceFormatOptions, volumeScaleCeiling } from "../chartVisualProfile";
import type { BandFillData, BandFillSeriesOptions } from "./customSeries/bandFillSeries";
import type { ChartIndicatorResultEntry } from "./chartIndicatorSeriesLifecycle";

function applyIndicatorSeriesStyle(
  seriesApi: IndicatorSeriesApi[],
  dataSeries: IndicatorResult["series"][number],
  cfg: IndicatorConfig,
  index: number,
  cacheKey: string,
  structureChanged: boolean,
  chartSettings: ChartIndicatorsOptions["chartSettings"],
  runtime: ChartRuntimeRefs,
) {
  const styleSignature = `${indicatorStyleSignature(dataSeries)}:${chartSettings.scales.indicatorNamesVisible}:${chartSettings.scales.indicatorValuesVisible}`;
  if (!structureChanged && runtime.indStyle.current.get(cacheKey) !== styleSignature) {
    incrementChartPerformanceCounter("series.indicator.applyOptions.calls");
    const presentationOptions = {
      ...indicatorSeriesPriceFormatOptions(dataSeries),
      ...indicatorSeriesAutoscaleOptions(dataSeries, () => runtime.indVolumeCeiling.current.get(cacheKey)),
    };
    if (dataSeries.type === "bandFill") {
      seriesApi[index]!.applyOptions({
        color: dataSeries.color,
        title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
        lastValueVisible: false,
        ...presentationOptions,
      });
    } else if (dataSeries.type === "baselineFill") {
      seriesApi[index]!.applyOptions({
        baseValue: { type: "price", price: dataSeries.baseValue ?? 0 },
        topFillColor1: dataSeries.color,
        topFillColor2: dataSeries.color,
        bottomFillColor1: dataSeries.fillBelowBase ? dataSeries.color : "rgba(0, 0, 0, 0)",
        bottomFillColor2: dataSeries.fillBelowBase ? dataSeries.color : "rgba(0, 0, 0, 0)",
        lineVisible: dataSeries.lineVisible ?? false,
        title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
        lastValueVisible:
          chartSettings.scales.indicatorValuesVisible &&
          (dataSeries.lastValueVisible ?? cfg.separatePane),
        ...presentationOptions,
      });
    } else {
      seriesApi[index]!.applyOptions({
        color: dataSeries.color,
        ...(dataSeries.type === "histogram"
          ? {
              title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
              lastValueVisible:
                chartSettings.scales.indicatorValuesVisible &&
                (dataSeries.lastValueVisible ?? cfg.separatePane),
              ...presentationOptions,
            }
          : {
              lineWidth: dataSeries.lineWidth ?? 2,
              lineStyle: dataSeries.lineStyle ?? 0,
              title: chartSettings.scales.indicatorNamesVisible ? (cfg.name ?? cfg.type) : "",
              lastValueVisible:
                chartSettings.scales.indicatorValuesVisible &&
                (dataSeries.lastValueVisible ?? cfg.separatePane),
              ...presentationOptions,
            }),
      });
    }
  } else if (!structureChanged) {
    incrementChartPerformanceCounter("series.indicator.applyOptions.skipped");
  }
  runtime.indStyle.current.set(cacheKey, styleSignature);
}

function projectIndicatorSeriesData(
  dataSeries: IndicatorResult["series"][number],
  cfg: IndicatorConfig,
  candles: Candle[],
  indicatorViewport: CandleViewport | null,
  derivedDataEnabled: boolean,
  replayCutoff: ChartIndicatorsOptions["indicatorRuntimeContext"]["replayCutoff"],
  runtime: ChartRuntimeRefs,
) {
  return measureChartPerformance(
    "indicator.projection",
    () => {
      const source = indicatorSeriesDataThroughCutoff(
        indicatorSeriesDataForCandles(dataSeries, candles, runtime.visibleLogicalRange.current),
        replayCutoff,
        dataSeries.type !== "histogram",
      );
      const windowed =
        dataSeries.extendToVisibleRange || !derivedDataEnabled
          ? source
          : indicatorPointsInViewport(source, candles, indicatorViewport);
      incrementChartPerformanceCounter(
        "indicator.viewport.pointsAvoided",
        Math.max(0, source.length - windowed.length),
      );
      return windowed.map((point) => ({
        time: point.time as UTCTimestamp,
        value: point.value,
        ...(point.lowerValue != null ? { lowerValue: point.lowerValue } : {}),
        ...(point.color ? { color: point.color } : {}),
      }));
    },
    { candles: candles.length, indicator: cfg.type },
  );
}

type ProjectedIndicatorPoint = ReturnType<typeof projectIndicatorSeriesData>[number];

type ScalarIndicatorSeries = Exclude<
  IndicatorSeriesApi,
  ISeriesApi<"Custom", Time, BandFillData | WhitespaceData<Time>, BandFillSeriesOptions>
>;

function writeIndicatorSeriesData(
  seriesApi: IndicatorSeriesApi[],
  dataSeries: IndicatorResult["series"][number],
  cfg: IndicatorConfig,
  index: number,
  cacheKey: string,
  projected: ProjectedIndicatorPoint[],
  paneIndex: number,
  runtime: ChartRuntimeRefs,
  chart: IChartApi,
) {
  const previous = runtime.indData.current.get(cacheKey) ?? [];
  const plan = resolveIndicatorSeriesWritePlan(previous, projected);
  const initializePaneAutoScale =
    cfg.separatePane && shouldInitializeIndicatorPaneAutoScale(previous, projected);
  const ceiling =
    dataSeries.type === "histogram" && dataSeries.valueFormat === "volume"
      ? volumeScaleCeiling(projected)
      : undefined;
  if (ceiling == null) runtime.indVolumeCeiling.current.delete(cacheKey);
  else runtime.indVolumeCeiling.current.set(cacheKey, ceiling);
  runtime.indData.current.set(cacheKey, projected);

  if (dataSeries.type === "bandFill") {
    const customSeries = seriesApi[index] as ISeriesApi<
      "Custom",
      Time,
      BandFillData | WhitespaceData<Time>,
      BandFillSeriesOptions
    >;
    const bandPoints: BandFillData[] = projected.map((point) => ({
      time: point.time,
      value: point.value,
      lowerValue: point.lowerValue ?? point.value,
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
    const scalarSeries = seriesApi[index] as ScalarIndicatorSeries;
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
}

export function updateIndicatorResultSeries(
  chart: IChartApi,
  entry: ChartIndicatorResultEntry,
  state: IndicatorSeriesLifecycleState,
  options: ChartIndicatorsOptions,
  runtime: ChartRuntimeRefs,
) {
  entry.result.series.forEach((dataSeries, index) => {
    const cacheKey = `${entry.cfg.id}:${index}`;
    applyIndicatorSeriesStyle(
      state.series,
      dataSeries,
      entry.cfg,
      index,
      cacheKey,
      state.structureChanged,
      options.chartSettings,
      runtime,
    );
    const projected = projectIndicatorSeriesData(
      dataSeries,
      entry.cfg,
      options.candles,
      options.indicatorViewport,
      options.derivedDataEnabled,
      options.indicatorRuntimeContext.replayCutoff,
      runtime,
    );
    writeIndicatorSeriesData(
      state.series,
      dataSeries,
      entry.cfg,
      index,
      cacheKey,
      projected,
      state.paneIndex,
      runtime,
      chart,
    );
  });
}
