import type { MarketCandle } from "@/types";
import {
  incrementChartPerformanceCounter,
  measureChartPerformance,
} from "@/services/chartPerformanceProbe";
import {
  mergeHistoryWithLiveCandles,
  normalizeMarketCandleSeries,
  upsertMarketCandleIntoSeries,
} from "./candleSeries";
import {
  createCandleRepository,
  materializeCandleRepository,
  mergeHistoryIntoCandleRepository,
  upsertCandleRepository,
} from "./candleRepository";

type BenchmarkState = {
  repository: ReturnType<typeof createCandleRepository>;
  repositoryFlat: MarketCandle[];
  legacy: MarketCandle[];
  targetLength: number;
};

function sharedReferences(
  previous: readonly MarketCandle[],
  next: readonly MarketCandle[],
) {
  const previousItems = new Set(previous);
  return next.reduce((count, candle) => count + Number(previousItems.has(candle)), 0);
}

function sharedChunks<T>(previous: readonly T[], next: readonly T[]) {
  const previousItems = new Set(previous);
  return next.reduce((count, chunk) => count + Number(previousItems.has(chunk)), 0);
}

function benchmarkHistoryPrepends(
  candles: readonly MarketCandle[],
  state: BenchmarkState,
  remaining: number,
): void {
  const pageSize = Math.max(1, Math.ceil(remaining / 10));
  let cursor = remaining;

  while (cursor > 0) {
    const from = Math.max(0, cursor - pageSize);
    const history = candles.slice(from, cursor);
    const previousRepository = state.repository;
    const previousFlat = state.repositoryFlat;
    const previousLegacy = state.legacy;
    state.repository = measureChartPerformance(
      "candle.repository.benchmark.prepend",
      () => mergeHistoryIntoCandleRepository(state.repository, history, state.targetLength),
      { historyCandles: history.length, existingCandles: state.repository.length },
    );
    state.repositoryFlat = measureChartPerformance(
      "candle.repository.benchmark.materialize",
      () => materializeCandleRepository(state.repository),
      { candles: state.repository.length, chunks: state.repository.chunks.length },
    );
    state.legacy = measureChartPerformance(
      "candle.legacy.benchmark.prepend",
      () => mergeHistoryWithLiveCandles(history, state.legacy, state.targetLength),
      { historyCandles: history.length, existingCandles: state.legacy.length },
    );
    incrementChartPerformanceCounter("benchmark.repository.prepends");
    incrementChartPerformanceCounter(
      "benchmark.repository.candleReferencesReused",
      sharedReferences(previousFlat, state.repositoryFlat),
    );
    incrementChartPerformanceCounter(
      "benchmark.legacy.candleReferencesReused",
      sharedReferences(previousLegacy, state.legacy),
    );
    incrementChartPerformanceCounter(
      "benchmark.repository.chunksReused",
      sharedChunks(previousRepository.chunks, state.repository.chunks),
    );
    cursor = from;
  }
}

function benchmarkCorrections(state: BenchmarkState): void {
  const correctionCount = Math.min(10, state.repository.length);
  for (let correction = 0; correction < correctionCount; correction += 1) {
    const index = Math.floor(((correction + 1) * state.repository.length) / (correctionCount + 1));
    const existing = state.repositoryFlat[index];
    const corrected = { ...existing, close: existing.close + 0.001 * (correction + 1) };
    const previousRepository = state.repository;
    const previousFlat = state.repositoryFlat;
    const previousLegacy = state.legacy;
    state.repository = measureChartPerformance(
      "candle.repository.benchmark.correction",
      () => upsertCandleRepository(state.repository, corrected, state.targetLength),
      { candles: state.repository.length, index },
    );
    state.repositoryFlat = measureChartPerformance(
      "candle.repository.benchmark.materialize",
      () => materializeCandleRepository(state.repository),
      { candles: state.repository.length, chunks: state.repository.chunks.length },
    );
    state.legacy = measureChartPerformance(
      "candle.legacy.benchmark.correction",
      () => upsertMarketCandleIntoSeries(state.legacy, corrected, state.targetLength),
      { candles: state.legacy.length, index },
    );
    incrementChartPerformanceCounter("benchmark.repository.corrections");
    incrementChartPerformanceCounter(
      "benchmark.repository.candleReferencesReused",
      sharedReferences(previousFlat, state.repositoryFlat),
    );
    incrementChartPerformanceCounter(
      "benchmark.legacy.candleReferencesReused",
      sharedReferences(previousLegacy, state.legacy),
    );
    incrementChartPerformanceCounter(
      "benchmark.repository.chunksReused",
      sharedChunks(previousRepository.chunks, state.repository.chunks),
    );
  }
}

/** Development-only apples-to-apples legacy-array vs chunk-repository workload. */
export function runCandleRepositoryBenchmark(candles: readonly MarketCandle[]) {
  if (candles.length < 2) return;
  const initialBars = Math.min(900, candles.length);
  const targetLength = candles.length;
  const initial = candles.slice(candles.length - initialBars);
  const state: BenchmarkState = {
    repository: createCandleRepository(initial, targetLength),
    repositoryFlat: [],
    legacy: normalizeMarketCandleSeries(initial, targetLength),
    targetLength,
  };
  state.repositoryFlat = materializeCandleRepository(state.repository);
  benchmarkHistoryPrepends(candles, state, candles.length - initialBars);
  benchmarkCorrections(state);
  incrementChartPerformanceCounter("benchmark.repository.finalCandles", state.repository.length);
  incrementChartPerformanceCounter("benchmark.repository.finalChunks", state.repository.chunks.length);
}
