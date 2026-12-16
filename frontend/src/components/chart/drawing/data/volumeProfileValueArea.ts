import type { VolumeProfileSource } from "./volumeProfileObservations";

export interface VolumeProfileBin {
  low: number;
  high: number;
  upVolume: number;
  downVolume: number;
  volume: number;
  /** True for the single deterministic maximum-volume row. */
  isPointOfControl?: boolean;
  /** True when the row is included in the contiguous value area. */
  isValueArea?: boolean;
}

export interface VolumeProfileMetadata {
  /** Finest complete source available for the whole requested profile range. */
  source: VolumeProfileSource | null;
  observationCount: number;
  profileLow: number | null;
  profileHigh: number | null;
  totalVolume: number;
  valueAreaPercent: number;
  targetValueAreaVolume: number;
  valueAreaVolume: number;
  pointOfControlIndex: number | null;
  pointOfControlPrice: number | null;
  valueAreaLowIndex: number | null;
  valueAreaHighIndex: number | null;
  valueAreaLow: number | null;
  valueAreaHigh: number | null;
}

export interface VolumeProfileResult {
  bins: VolumeProfileBin[];
  metadata: VolumeProfileMetadata;
}

export function emptyVolumeProfileMetadata(
  valueAreaPercent: number,
  source: VolumeProfileSource | null = null,
  observationCount = 0,
  profileLow: number | null = null,
  profileHigh: number | null = null,
): VolumeProfileMetadata {
  return {
    source,
    observationCount,
    profileLow,
    profileHigh,
    totalVolume: 0,
    valueAreaPercent,
    targetValueAreaVolume: 0,
    valueAreaVolume: 0,
    pointOfControlIndex: null,
    pointOfControlPrice: null,
    valueAreaLowIndex: null,
    valueAreaHighIndex: null,
    valueAreaLow: null,
    valueAreaHigh: null,
  };
}

export function annotateVolumeProfile(
  bins: VolumeProfileBin[],
  valueAreaPercent: number,
  source: VolumeProfileSource,
  observationCount: number,
  profileLow: number,
  profileHigh: number,
): VolumeProfileMetadata {
  const totalVolume = bins.reduce((sum, bin) => sum + bin.volume, 0);
  const targetValueAreaVolume = totalVolume * valueAreaPercent / 100;
  if (totalVolume <= 0) {
    return emptyVolumeProfileMetadata(
      valueAreaPercent,
      source,
      observationCount,
      profileLow,
      profileHigh,
    );
  }

  // Keeping the first maximum makes equal-volume POC rows deterministic.
  let pointOfControlIndex = 0;
  for (let index = 1; index < bins.length; index++) {
    if (bins[index].volume > bins[pointOfControlIndex].volume) {
      pointOfControlIndex = index;
    }
  }

  let valueAreaLowIndex = pointOfControlIndex;
  let valueAreaHighIndex = pointOfControlIndex;
  let valueAreaVolume = bins[pointOfControlIndex].volume;
  while (valueAreaVolume < targetValueAreaVolume) {
    const below = valueAreaLowIndex - 1;
    const above = valueAreaHighIndex + 1;
    if (below < 0 && above >= bins.length) break;

    let candidate: number;
    if (below < 0) candidate = above;
    else if (above >= bins.length) candidate = below;
    else if (bins[above].volume > bins[below].volume) candidate = above;
    else if (bins[below].volume > bins[above].volume) candidate = below;
    else {
      const belowDistance = pointOfControlIndex - below;
      const aboveDistance = above - pointOfControlIndex;
      candidate = aboveDistance <= belowDistance ? above : below;
    }

    const remaining = targetValueAreaVolume - valueAreaVolume;
    // TradingView stops before a row that would exceed the selected VA target.
    if (bins[candidate].volume > remaining) break;
    valueAreaVolume += bins[candidate].volume;
    valueAreaLowIndex = Math.min(valueAreaLowIndex, candidate);
    valueAreaHighIndex = Math.max(valueAreaHighIndex, candidate);
  }

  bins.forEach((bin, index) => {
    bin.isPointOfControl = index === pointOfControlIndex;
    bin.isValueArea =
      index >= valueAreaLowIndex && index <= valueAreaHighIndex;
  });
  const pointOfControl = bins[pointOfControlIndex];
  return {
    source,
    observationCount,
    profileLow,
    profileHigh,
    totalVolume,
    valueAreaPercent,
    targetValueAreaVolume,
    valueAreaVolume,
    pointOfControlIndex,
    pointOfControlPrice: (pointOfControl.low + pointOfControl.high) / 2,
    valueAreaLowIndex,
    valueAreaHighIndex,
    valueAreaLow: bins[valueAreaLowIndex].low,
    valueAreaHigh: bins[valueAreaHighIndex].high,
  };
}
