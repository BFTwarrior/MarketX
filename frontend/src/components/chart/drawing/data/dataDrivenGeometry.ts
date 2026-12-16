import type { DrawingDataSample } from "../../../../types/drawing";
import {
  resolveRegressionTrendConfig,
  type RegressionTrendProperties,
  type RegressionTrendSource,
} from "../../../../types/regressionTrend";

export {
  DEFAULT_VOLUME_PROFILE_VALUE_AREA_PERCENT,
  MAX_VOLUME_PROFILE_BINS,
  calculateVolumeProfile,
  volumeProfile,
} from "./volumeProfileDistribution";
export type {
  VolumeProfileBin,
  VolumeProfileMetadata,
  VolumeProfileResult,
  VolumeProfileSource,
} from "./volumeProfileDistribution";

export function anchoredVwap(
  samples: readonly DrawingDataSample[],
  source: RegressionTrendSource = "hlc3",
) {
  let cumulativeVolume = 0;
  let cumulativeValue = 0;
  return samples.map((sample) => {
    const volume = Math.max(0, sample.volume);
    cumulativeVolume += volume;
    cumulativeValue += regressionSourceValue(sample, source) * volume;
    return { time: sample.time, value: cumulativeVolume ? cumulativeValue / cumulativeVolume : sample.close };
  });
}

/** Anchored VWAP values with the cumulative population-deviation band around their running mean. */
export function anchoredVwapBands(
  samples: readonly DrawingDataSample[],
  multiplier = 1,
  source: RegressionTrendSource = "hlc3",
) {
  const values = anchoredVwap(samples, source);
  const safeMultiplier = Number.isFinite(multiplier) ? Math.max(0, multiplier) : 1;
  let mean = 0;
  let sumSquaredDeviations = 0;

  return values.map((point, index) => {
    const count = index + 1;
    const delta = point.value - mean;
    mean += delta / count;
    sumSquaredDeviations += delta * (point.value - mean);
    const deviation = Math.sqrt(Math.max(0, sumSquaredDeviations / count));
    const offset = deviation * safeMultiplier;
    return {
      ...point,
      upper: point.value + offset,
      lower: point.value - offset,
    };
  });
}

export function regressionSourceValue(
  sample: DrawingDataSample,
  source: RegressionTrendSource,
): number {
  switch (source) {
    case "open": return sample.open;
    case "high": return sample.high;
    case "low": return sample.low;
    case "hl2": return (sample.high + sample.low) / 2;
    case "hlc3": return (sample.high + sample.low + sample.close) / 3;
    case "ohlc4": return (sample.open + sample.high + sample.low + sample.close) / 4;
    case "hlcc4": return (sample.high + sample.low + sample.close + sample.close) / 4;
    case "close":
    default:
      return sample.close;
  }
}

export function regressionChannel(
  samples: readonly DrawingDataSample[],
  options?: RegressionTrendProperties,
) {
  const config = resolveRegressionTrendConfig(options);
  const sourceValues = samples.map((sample) =>
    regressionSourceValue(sample, config.regressionSource),
  );
  if (samples.length === 0) {
    return {
      slope: 0,
      intercept: 0,
      deviation: 0,
      correlation: 0,
      sourceValues,
      values: [] as number[],
      upperValues: [] as number[],
      lowerValues: [] as number[],
      config,
    };
  }
  const n = samples.length;
  const meanX = (n - 1) / 2;
  const meanY = sourceValues.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0, varianceX = 0, varianceY = 0;
  for (let index = 0; index < n; index++) {
    const dx = index - meanX, dy = sourceValues[index] - meanY;
    covariance += dx * dy; varianceX += dx * dx; varianceY += dy * dy;
  }
  const slope = varianceX ? covariance / varianceX : 0;
  const intercept = meanY - slope * meanX;
  const values = samples.map((_, index) => intercept + slope * index);
  const deviation = Math.sqrt(
    sourceValues.reduce(
      (sum, value, index) => sum + (value - values[index]) ** 2,
      0,
    ) / n,
  );
  const correlation = varianceX && varianceY ? covariance / Math.sqrt(varianceX * varianceY) : 0;
  return {
    slope,
    intercept,
    deviation,
    correlation,
    sourceValues,
    values,
    upperValues: config.regressionUseUpperDeviation
      ? values.map(
          (value) => value + deviation * config.regressionUpperDeviation,
        )
      : [],
    lowerValues: config.regressionUseLowerDeviation
      ? values.map(
          (value) => value + deviation * config.regressionLowerDeviation,
        )
      : [],
    config,
  };
}
