import type { DrawingDataSample } from "../../../../types/drawing";
import { hasCompleteLowerTimeframeCoverage } from "./volumeProfileDetail";

export type VolumeProfileSource =
  | "ticks"
  | "lower-timeframe"
  | "chart-timeframe";

export interface VolumeProfileObservation {
  low: number;
  high: number;
  price: number;
  volume: number;
  isUp: boolean;
}

function finitePrice(value: number): boolean {
  return Number.isFinite(value);
}

function barObservation(bar: {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}, strictUp = false): VolumeProfileObservation | null {
  if (
    !finitePrice(bar.open) ||
    !finitePrice(bar.high) ||
    !finitePrice(bar.low) ||
    !finitePrice(bar.close) ||
    !Number.isFinite(bar.volume)
  ) {
    return null;
  }
  return {
    low: Math.min(bar.low, bar.high),
    high: Math.max(bar.low, bar.high),
    price: (bar.high + bar.low + bar.close) / 3,
    volume: Math.max(0, bar.volume),
    // AVP/FRVP document the strict close > open rule for a profile built from
    // one chart bar. Lower-timeframe bars use the shared close >= open rule.
    isUp: strictUp ? bar.close > bar.open : bar.close >= bar.open,
  };
}

export interface SelectedVolumeProfileObservations {
  source: VolumeProfileSource;
  observations: VolumeProfileObservation[];
}

interface TickObservationSelection {
  observations: VolumeProfileObservation[];
  hasCompleteMeasuredVolume: boolean;
}

function tickObservations(
  samples: readonly DrawingDataSample[],
): TickObservationSelection | null {
  const observations: VolumeProfileObservation[] = [];
  let hasCompleteMeasuredVolume = true;
  let previousPrice: number | null = null;
  for (const sample of samples) {
    if (!sample.ticks?.length || sample.ticksComplete !== true) return null;
    for (const tick of sample.ticks) {
      if (!finitePrice(tick.price)) continue;
      const volume = tick.volume == null ? 1 : Math.max(0, tick.volume);
      if (!Number.isFinite(volume)) continue;
      if (tick.volume == null) hasCompleteMeasuredVolume = false;
      const reference = previousPrice ?? sample.open;
      observations.push({
        low: tick.price,
        high: tick.price,
        price: tick.price,
        volume,
        isUp: tick.direction
          ? tick.direction === "up"
          : tick.price >= reference,
      });
      previousPrice = tick.price;
    }
  }
  return observations.length
    ? { observations, hasCompleteMeasuredVolume }
    : null;
}

function lowerTimeframeObservations(
  samples: readonly DrawingDataSample[],
): VolumeProfileObservation[] | null {
  if (!hasCompleteLowerTimeframeCoverage(samples)) return null;
  const observations = samples.flatMap((sample) =>
    sample.subBars!.flatMap((bar) => {
      const observation = barObservation(bar);
      return observation ? [observation] : [];
    }),
  );
  return observations.length ? observations : null;
}

/**
 * TradingView calculates one profile at one consistent resolution. A partial
 * detailed snapshot therefore falls back for the complete range instead of
 * silently mixing chart bars with lower-timeframe or tick observations.
 */
export function profileObservations(
  samples: readonly DrawingDataSample[],
): SelectedVolumeProfileObservations {
  const ticks = tickObservations(samples);
  const lowerTimeframe = lowerTimeframeObservations(samples);
  // Price-level ticks are the finest source when they carry measured quote
  // volume. A stream of unit-volume price updates, however, must not displace
  // complete OHLCV bars whose volume is materially better evidence.
  if (ticks?.hasCompleteMeasuredVolume) {
    return { source: "ticks", observations: ticks.observations };
  }
  if (lowerTimeframe) {
    return { source: "lower-timeframe", observations: lowerTimeframe };
  }
  if (ticks) return { source: "ticks", observations: ticks.observations };

  const strictSingleBar = samples.length === 1;
  return {
    source: "chart-timeframe",
    observations: samples.flatMap((sample) => {
      const observation = barObservation(sample, strictSingleBar);
      return observation ? [observation] : [];
    }),
  };
}
