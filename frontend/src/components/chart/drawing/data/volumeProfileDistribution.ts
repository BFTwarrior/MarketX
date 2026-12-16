import type { DrawingDataSample } from "../../../../types/drawing";
import type { VolumeProfileRowsLayout } from "../../../../types/volumeProfile";
import {
  profileObservations,
  type VolumeProfileObservation,
} from "./volumeProfileObservations";

export type { VolumeProfileSource } from "./volumeProfileObservations";

import {
  annotateVolumeProfile,
  emptyVolumeProfileMetadata,
  type VolumeProfileBin,
  type VolumeProfileResult,
} from "./volumeProfileValueArea";
export type { VolumeProfileBin, VolumeProfileMetadata, VolumeProfileResult } from "./volumeProfileValueArea";

export const DEFAULT_VOLUME_PROFILE_VALUE_AREA_PERCENT = 70;
export const MAX_VOLUME_PROFILE_BINS = 1_000;

function addVolumeToBin(
  bins: VolumeProfileBin[],
  index: number,
  observation: VolumeProfileObservation,
  volume = observation.volume,
) {
  const bin = bins[index];
  bin.volume += volume;
  if (observation.isUp) bin.upVolume += volume;
  else bin.downVolume += volume;
}

function distributeVolumeAcrossOverlaps(
  bins: VolumeProfileBin[],
  observation: VolumeProfileObservation,
  first: number,
  last: number,
  tolerance: number,
  pointIndex: (price: number) => number,
) {
  const overlaps: Array<{ index: number; amount: number }> = [];
  let totalOverlap = 0;
  for (let index = first; index <= last; index++) {
    const bin = bins[index];
    const amount = Math.max(
      0,
      Math.min(observation.high, bin.high) - Math.max(observation.low, bin.low),
    );
    if (amount <= 0) continue;
    overlaps.push({ index, amount });
    totalOverlap += amount;
  }

  if (totalOverlap <= tolerance || overlaps.length === 0) {
    addVolumeToBin(bins, pointIndex(observation.price), observation);
    return;
  }

  let assigned = 0;
  overlaps.forEach(({ index, amount }, overlapIndex) => {
    const volume = overlapIndex === overlaps.length - 1
      ? observation.volume - assigned
      : observation.volume * amount / totalOverlap;
    assigned += volume;
    addVolumeToBin(bins, index, observation, volume);
  });
}

function addObservationToBins(
  bins: VolumeProfileBin[],
  observation: VolumeProfileObservation,
  profileLow: number,
  step: number,
) {
  if (observation.volume <= 0 || bins.length === 0) return;
  const pointIndex = (price: number) => Math.min(
    bins.length - 1,
    Math.max(0, Math.floor((price - profileLow) / step)),
  );
  const span = observation.high - observation.low;
  const tolerance = Number.EPSILON * Math.max(
    1,
    Math.abs(observation.high),
    Math.abs(observation.low),
  );
  if (span <= tolerance) {
    addVolumeToBin(bins, pointIndex(observation.price), observation);
    return;
  }

  const first = pointIndex(observation.low);
  const last = Math.min(
    bins.length - 1,
    Math.max(first, Math.ceil((observation.high - profileLow) / step) - 1),
  );
  distributeVolumeAcrossOverlaps(
    bins,
    observation,
    first,
    last,
    tolerance,
    pointIndex,
  );
}

function resolveVolumeProfileLayout(
  low: number,
  high: number,
  requestedCount: number,
  rowSizing?: { layout: VolumeProfileRowsLayout; tickSize?: number },
): { profileLow: number; step: number; count: number } {
  const flat = high === low;
  const tickSize = rowSizing?.tickSize;
  const canAlignToTicks = Number.isFinite(tickSize) && Number(tickSize) > 0;
  if (!flat && canAlignToTicks) {
    const tick = Number(tickSize);
    const firstTick = Math.floor(low / tick + 1e-9);
    const lastTick = Math.ceil(high / tick - 1e-9);
    const totalTicks = Math.max(1, lastTick - firstTick);
    const requestedStepTicks = rowSizing?.layout === "ticks-per-row"
      ? requestedCount
      : totalTicks / requestedCount;
    let ticksPerRow = Math.max(1, Math.floor(requestedStepTicks));
    if (rowSizing?.layout !== "ticks-per-row") {
      const upper = Math.max(ticksPerRow, Math.ceil(requestedStepTicks));
      const candidates = [...new Set([ticksPerRow, upper])];
      ticksPerRow = candidates.reduce((best, candidate) => {
        const candidateRows = Math.ceil(totalTicks / candidate);
        const bestRows = Math.ceil(totalTicks / best);
        const candidateDistance = Math.abs(candidateRows - requestedCount);
        const bestDistance = Math.abs(bestRows - requestedCount);
        return candidateDistance < bestDistance || (
          candidateDistance === bestDistance &&
          Math.abs(candidate - requestedStepTicks) < Math.abs(best - requestedStepTicks)
        ) ? candidate : best;
      });
    }
    ticksPerRow = Math.max(ticksPerRow, Math.ceil(totalTicks / MAX_VOLUME_PROFILE_BINS));
    const count = Math.max(1, Math.min(MAX_VOLUME_PROFILE_BINS, Math.ceil(totalTicks / ticksPerRow)));
    return { profileLow: firstTick * tick, step: ticksPerRow * tick, count };
  }

  const flatStep = Math.max(Math.abs(low) * 1e-12, Number.EPSILON);
  const profileLow = flat ? low - flatStep / 2 : low;
  const count = flat ? 1 : requestedCount;
  const step = (flat ? high + flatStep / 2 : high - profileLow) / count;
  return { profileLow, step, count };
}

/**
 * Calculates the histogram plus POC/value-area metadata. Tick data is the most
 * precise source, followed by lower-timeframe bars. Historical snapshots that
 * have neither fall back to chart bars for the complete range.
 */
export function calculateVolumeProfile(
  samples: readonly DrawingDataSample[],
  requestedBins = 24,
  requestedValueAreaPercent = DEFAULT_VOLUME_PROFILE_VALUE_AREA_PERCENT,
  rowSizing?: { layout: VolumeProfileRowsLayout; tickSize?: number },
): VolumeProfileResult {
  const valueAreaPercent = Number.isFinite(requestedValueAreaPercent)
    ? Math.max(0, Math.min(100, requestedValueAreaPercent))
    : DEFAULT_VOLUME_PROFILE_VALUE_AREA_PERCENT;
  const selected = profileObservations(samples);
  const { observations, source } = selected;
  if (!observations.length) {
    return {
      bins: [],
      metadata: emptyVolumeProfileMetadata(valueAreaPercent, source),
    };
  }

  const low = Math.min(...observations.map((observation) => observation.low));
  const high = Math.max(...observations.map((observation) => observation.high));
  const requestedCount = Number.isFinite(requestedBins)
    ? Math.max(1, Math.min(MAX_VOLUME_PROFILE_BINS, Math.floor(requestedBins)))
    : 24;
  const layout = resolveVolumeProfileLayout(low, high, requestedCount, rowSizing);
  const bins: VolumeProfileBin[] = Array.from({ length: layout.count }, (_, index) => ({
    low: layout.profileLow + index * layout.step,
    high: layout.profileLow + (index + 1) * layout.step,
    upVolume: 0,
    downVolume: 0,
    volume: 0,
  }));
  for (const observation of observations) {
    addObservationToBins(bins, observation, layout.profileLow, layout.step);
  }
  return {
    bins,
    metadata: annotateVolumeProfile(
      bins,
      valueAreaPercent,
      source,
      observations.length,
      low,
      high,
    ),
  };
}

/** Backward-compatible histogram-only API used by existing profile adapters. */
export function volumeProfile(
  samples: readonly DrawingDataSample[],
  requestedBins = 24,
  requestedValueAreaPercent = DEFAULT_VOLUME_PROFILE_VALUE_AREA_PERCENT,
): VolumeProfileBin[] {
  return calculateVolumeProfile(
    samples,
    requestedBins,
    requestedValueAreaPercent,
  ).bins;
}
