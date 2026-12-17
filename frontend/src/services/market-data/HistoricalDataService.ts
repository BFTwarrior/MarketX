/**
 * HistoricalDataService (Phase 1, Step 7).
 *
 * Loads historical candles over REST before the realtime feed takes over,
 * routed to the right provider via the symbol registry and normalized to
 * unified `MarketCandle[]` (ascending by time; unfinished bars retain `closed: false`).
 *
 *  - Binance:  `GET /api/v3/klines` (max 1000/request → paginated with `endTime`).
 *  - TwelveData: `GET /time_series` (`outputsize` up to 5000, `order=ASC`).
 *  - OANDA:    `GET /v3/instruments/{instrument}/candles` (max 5000, `price=MBA`).
 *
 * Pure service layer — returns candles; callers (hooks/chart) push them into
 * `marketDataStore.setCandles`. CORS-friendly endpoints (client fetch).
 */
import { TF_SECONDS, type HistoryRequest, type MarketCandle, type Timeframe } from "@/types";
import { getMarketSymbol, twelveDataSymbol } from "./symbols";
import { fetchPublicExchangeCandles } from "./publicExchangeData";
import { getMt5HistoryAround } from "@/services/api/resources/mt5Api";
import { AGGREGATED_TIMEFRAME_SOURCE, aggregateTimeframe, seedTimeframeAggregationSource } from "./timeframeAggregation";
import {
  calendarSourceBudget,
  type CalendarMonthTarget,
} from "./calendarMonthAggregation";
import { HistoricalDataProviderClient } from "./historicalDataProviderClient";
import {
  aggregateMinimumFreshBarTime,
  dedupeAscending,
  toClosedHistoryCandles,
} from "./historicalDataNormalization";

const MAX_LIMIT = 5000;

export interface HistoricalDataServiceOptions {
  twelveDataApiKey?: string;
  oandaApiKey?: string;
  oandaPractice?: boolean;
  /** Bound each Binance REST page so a stalled socket cannot leave charts loading forever. */
  binanceRequestTimeoutMs?: number;
}

export interface LoadHistoryOptions {
  signal?: AbortSignal;
}

export interface LoadHistoryAroundRequest {
  symbol: string;
  timeframe: Timeframe;
  time: number;
  limit?: number;
}

export interface HistoryAroundResult {
  candles: MarketCandle[];
  requestedTime: number;
  resolvedTime: number;
}

/** A history window plus pagination state returned by providers that expose it. */
export interface HistoryPageResult {
  candles: MarketCandle[];
  /** For a `before` request, whether the provider has more bars to the left. */
  hasMore?: boolean;
  /** Whether a latest MT5 window is authoritative for the current timeframe bar. */
  authoritative?: boolean;
  stale?: boolean;
  refreshPending?: boolean;
  freshnessKnown?: boolean;
  lastBarTime?: number;
  minimumFreshBarTime?: number;
  refreshExhausted?: boolean;
}

import { loadCustomHistory } from "./customDataClient";

export class HistoricalDataService {
  private readonly providers: HistoricalDataProviderClient;

  constructor(opts: HistoricalDataServiceOptions = {}) {
    this.providers = new HistoricalDataProviderClient(opts);
  }

  /** Load up to `limit` (capped 5000) candles, optionally ending before `before` (sec). */
  async loadHistory(req: HistoryRequest, options: LoadHistoryOptions = {}): Promise<MarketCandle[]> {
    const page = await this.loadHistoryPage(req, options);
    return page.candles;
  }

  /**
   * Load a history page while retaining provider pagination metadata.
   * Existing callers should use loadHistory(); the chart's left-pagination path
   * uses this method so a transient empty page is not mistaken for exhaustion.
   */
  async loadHistoryPage(
    req: HistoryRequest,
    options: LoadHistoryOptions = {},
  ): Promise<HistoryPageResult> {
    const { symbol, timeframe, limit = 1500 } = req;
    const capped = Math.min(Math.max(limit, 1), MAX_LIMIT);
    const meta = getMarketSymbol(symbol);
    const aggregation = AGGREGATED_TIMEFRAME_SOURCE[timeframe];
    if (aggregation) {
      return this.loadAggregatedHistoryPage(req, aggregation, capped, options);
    }
    return this.loadProviderHistoryPage(req, meta, capped, options);
  }

  private async loadAggregatedHistoryPage(
    req: HistoryRequest,
    aggregation: NonNullable<(typeof AGGREGATED_TIMEFRAME_SOURCE)[Timeframe]>,
    capped: number,
    options: LoadHistoryOptions,
  ): Promise<HistoryPageResult> {
    const { symbol, timeframe, before, refresh } = req;
    // Fixed-width targets need `bars` base bars per target bar. Calendar-month
    // targets do not: their `bars` is a month count, so the budget comes from
    // calendarSourceBudget instead of a flat multiplication (`3 × 3M` months
    // is right, while `3 × 2592000s` is not a quarter).
    let sourceLimit = aggregation.calendarMonths
      ? calendarSourceBudget(aggregation.calendarMonths as CalendarMonthTarget, capped)
      : capped * aggregation.bars + aggregation.bars - 1;
    let base: MarketCandle[] = [];
    let candles: MarketCandle[] = [];
    let sourceHasMore = false;
    let bufferedOlder = false;
    // Freshness evidence belongs to the page holding the newest source bars.
    // Older cursor pages are historical by definition and must not replace it.
    let newestPage: HistoryPageResult | undefined;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const sourcePages: MarketCandle[] = [];
      let remaining = sourceLimit;
      let cursor = before == null ? undefined : before - 1;
      newestPage = undefined;
      while (remaining > 0) {
        const pageLimit = Math.min(remaining, MAX_LIMIT);
        const page = await this.loadHistoryPage(
          { symbol, timeframe: aggregation.timeframe, limit: pageLimit, before: cursor, refresh },
          options,
        );
        sourceHasMore = page.hasMore ?? page.candles.length >= pageLimit;
        if (page.candles.length === 0) break;
        newestPage ??= page;
        sourcePages.unshift(...page.candles);
        remaining -= page.candles.length;
        if (!page.hasMore || page.candles.length < pageLimit) break;
        cursor = page.candles[0].time - 1;
      }
      base = dedupeAscending(sourcePages);
      const aggregated = aggregateTimeframe(base, timeframe);
      bufferedOlder = aggregated.length > capped;
      candles = aggregated.slice(-capped);
      if (candles.length >= capped || base.length < sourceLimit) break;
      sourceLimit *= 2;
    }
    if (candles.length === 0) {
      throw new Error(`Insufficient ${aggregation.timeframe} source candles to aggregate ${timeframe}`);
    }
    seedTimeframeAggregationSource(symbol, aggregation.timeframe, base);
    const lastBarTime = candles[candles.length - 1]!.time;
    return {
      candles,
      hasMore: bufferedOlder || sourceHasMore,
      // The base page is the authority for freshness. Copying the verdict is
      // what lets an authoritative MT5 1m window publish a derived 7m/2m
      // page; returning candles alone made every aggregated MT5 chart look
      // unverifiable and therefore unpublishable.
      authoritative: newestPage?.authoritative,
      stale: newestPage?.stale,
      refreshPending: newestPage?.refreshPending,
      freshnessKnown: newestPage?.freshnessKnown,
      // Aggregate time, not the base page's last 1m bar time. The chart's
      // freshness consumer compares this against minimumFreshBarTime.
      lastBarTime,
      minimumFreshBarTime: aggregateMinimumFreshBarTime(newestPage, lastBarTime),
      refreshExhausted: newestPage?.refreshExhausted,
    };
  }

  private async loadProviderHistoryPage(
    req: HistoryRequest,
    meta: ReturnType<typeof getMarketSymbol>,
    capped: number,
    options: LoadHistoryOptions,
  ): Promise<HistoryPageResult> {
    const { symbol, timeframe, before, refresh } = req;
    const providerSymbol = meta?.providerSymbol ?? symbol;
    const provider = meta?.provider;
    if (provider === "custom") {
      const candles = await loadCustomHistory(symbol, timeframe, capped, before, options.signal);
      return { candles, hasMore: candles.length >= capped };
    }

    if (provider === "mt5") {
      return this.providers.loadMt5Page(providerSymbol, timeframe, capped, before, refresh, options);
    }

    if (provider === "oanda") {
      if (this.providers.shouldUseTwelveDataForOanda()) {
        const candles = await this.providers.loadTwelveData(twelveDataSymbol(symbol), timeframe, capped, before);
        return {
          candles,
          hasMore: candles.length >= capped,
        };
      }
      const candles = await this.providers.loadOanda(providerSymbol, timeframe, capped, before);
      return {
        candles,
        hasMore: candles.length >= capped,
      };
    }
    if (provider === "twelvedata") {
      const candles = await this.providers.loadTwelveData(twelveDataSymbol(symbol), timeframe, capped, before);
      return {
        candles,
        hasMore: candles.length >= capped,
      };
    }
    if (provider === "bybit" || provider === "okx" || provider === "bitget" || provider === "gate") {
      const candles = await fetchPublicExchangeCandles(
        provider,
        providerSymbol,
        timeframe,
        capped,
        before,
        options.signal,
      );
      return { candles, hasMore: candles.length >= capped };
    }
    const candles = await this.providers.loadBinance(
      providerSymbol,
      timeframe,
      capped,
      before,
      options.signal,
      refresh,
    );
    return {
      candles,
      hasMore: candles.length >= capped,
    };
  }

  /** Load a bounded candle window containing the first tradable bar at/after `time`. */
  async loadHistoryAround(
    req: LoadHistoryAroundRequest,
    options: LoadHistoryOptions = {},
  ): Promise<HistoryAroundResult> {
    const { symbol, timeframe, time } = req;
    const limit = Math.min(Math.max(req.limit ?? 600, 10), MAX_LIMIT);
    const meta = getMarketSymbol(symbol);
    const providerSymbol = meta?.providerSymbol ?? symbol;

    if (meta?.provider === "mt5") {
      const snapshot = await getMt5HistoryAround(
        {
          symbol: providerSymbol,
          timeframe,
          time,
          limit,
        },
        {
          signal: options.signal,
        },
      );
      const candles = dedupeAscending(toClosedHistoryCandles(snapshot.candles));
      const resolvedTime = snapshot.resolvedTime ?? candles.find((candle) => candle.time >= time)?.time;
      if (!resolvedTime) {
        throw new Error(
          snapshot.lastError || `MT5 has no candle at or after the selected time for ${symbol} ${timeframe}`,
        );
      }
      return {
        candles,
        requestedTime: snapshot.requestedTime || time,
        resolvedTime,
      };
    }

    // Non-MT5 providers already expose a `before` cursor. Ask for a window
    // whose right half is after the target, then resolve the first tradable bar.
    const step = TF_SECONDS[timeframe];
    const before = time + step * Math.max(2, Math.ceil(limit / 2));
    const candles = await this.loadHistory(
      {
        symbol,
        timeframe,
        limit,
        before,
      },
      options,
    );
    const resolvedTime = candles.find((candle) => candle.time >= time)?.time;
    if (!resolvedTime) {
      throw new Error(`No candle exists at or after the selected time for ${symbol} ${timeframe}`);
    }
    return { candles, requestedTime: time, resolvedTime };
  }


}

// ---- singleton --------------------------------------------------------------
let singleton: HistoricalDataService | null = null;

export function getHistoricalDataService(opts?: HistoricalDataServiceOptions): HistoricalDataService {
  if (!singleton) singleton = new HistoricalDataService(opts);
  return singleton;
}
