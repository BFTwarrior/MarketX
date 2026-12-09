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
import { getMt5History, getMt5HistoryAround } from "@/services/api/resources/mt5Api";
import {
  isAuthoritativeMt5HistorySnapshot,
  mt5HistoryFreshnessError,
} from "./mt5HistoryFreshness";
import { AGGREGATED_TIMEFRAME_SOURCE, aggregateTimeframe, seedTimeframeAggregationSource } from "./timeframeAggregation";
import {
  calendarSourceBudget,
  type CalendarMonthTarget,
} from "./calendarMonthAggregation";
import { HistoryRequestFlightPool } from "./historyRequestFlight";

// Binance's public market-data host exposes the same REST klines contract but
// avoids the regional HTTP 451 returned by the trading API domain.
const BINANCE_KLINES = "https://data-api.binance.vision/api/v3/klines";
const TWELVEDATA_TS = "https://api.twelvedata.com/time_series";
const OANDA_PRACTICE = "https://api-fxpractice.oanda.com/v3";
const OANDA_LIVE = "https://api-fxtrade.oanda.com/v3";
const MAX_LIMIT = 5000;
const BINANCE_PAGE = 1000;
const DEFAULT_BINANCE_REQUEST_TIMEOUT_MS = 15_000;
const MT5_HISTORY_ATTEMPTS = 2;
const MT5_HISTORY_RETRY_DELAY_MS = 1500;

/** Unified Timeframe → Binance interval. */
const TF_TO_BINANCE: Record<Timeframe, string> = {
  "1m": "1m",
  "2m": "1m",
  "3m": "3m",
  "5m": "5m",
  "10m": "1m",
  "15m": "15m",
  "30m": "30m",
  "45m": "5m",
  "1H": "1h",
  "2H": "2h",
  "3H": "5m",
  "4H": "4h",
  "1D": "1d",
  "1W": "1w",
  "1M": "1M",
};

/** Unified Timeframe → TwelveData interval. */
const TF_TO_TD: Record<Timeframe, string> = {
  "1m": "1min",
  "2m": "",
  "3m": "5min",
  "5m": "5min",
  "10m": "",
  "15m": "15min",
  "30m": "30min",
  "45m": "",
  "1H": "1h",
  "2H": "2h",
  "3H": "",
  "4H": "4h",
  "1D": "1day",
  "1W": "1week",
  "1M": "1month",
};

/** Unified Timeframe → OANDA granularity. */
const TF_TO_OANDA: Record<Timeframe, string> = {
  "1m": "M1",
  "2m": "",
  "3m": "M3",
  "5m": "M5",
  "10m": "",
  "15m": "M15",
  "30m": "M30",
  "45m": "",
  "1H": "H1",
  "2H": "H2",
  "3H": "",
  "4H": "H4",
  "1D": "D",
  "1W": "W",
  "1M": "M",
};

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
  private readonly tdKey: string;
  private readonly oandaKey: string;
  private readonly oandaBase: string;
  private readonly binanceRequestTimeoutMs: number;
  private readonly binanceHistoryFlights = new HistoryRequestFlightPool(16);

  constructor(opts: HistoricalDataServiceOptions = {}) {
    this.tdKey = opts.twelveDataApiKey ?? process.env.NEXT_PUBLIC_TWELVEDATA_API_KEY ?? "";
    this.oandaKey = opts.oandaApiKey ?? process.env.NEXT_PUBLIC_OANDA_API_KEY ?? "";
    this.oandaBase = opts.oandaPractice !== false ? OANDA_PRACTICE : OANDA_LIVE;
    this.binanceRequestTimeoutMs = Number.isFinite(opts.binanceRequestTimeoutMs) &&
      Number(opts.binanceRequestTimeoutMs) > 0
      ? Number(opts.binanceRequestTimeoutMs)
      : DEFAULT_BINANCE_REQUEST_TIMEOUT_MS;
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
  async loadHistoryPage(req: HistoryRequest, options: LoadHistoryOptions = {}): Promise<HistoryPageResult> {
    const { symbol, timeframe, limit = 1500, before, refresh } = req;
    const capped = Math.min(Math.max(limit, 1), MAX_LIMIT);
    const meta = getMarketSymbol(symbol);
    const providerSymbol = meta?.providerSymbol ?? symbol;
    const provider = meta?.provider;

    const aggregation = AGGREGATED_TIMEFRAME_SOURCE[timeframe];
    if (aggregation) {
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

    if (provider === "custom") {
      const candles = await loadCustomHistory(symbol, timeframe, capped, before, options.signal);
      return { candles, hasMore: candles.length >= capped };
    }

    if (provider === "mt5") {
      return this.loadMt5Page(providerSymbol, timeframe, capped, before, refresh, options);
    }

    if (provider === "oanda") {
      if (!this.oandaKey && this.tdKey) {
        const candles = await this.loadTwelveData(twelveDataSymbol(symbol), timeframe, capped, before);
        return {
          candles,
          hasMore: candles.length >= capped,
        };
      }
      const candles = await this.loadOanda(providerSymbol, timeframe, capped, before);
      return {
        candles,
        hasMore: candles.length >= capped,
      };
    }
    if (provider === "twelvedata") {
      const candles = await this.loadTwelveData(twelveDataSymbol(symbol), timeframe, capped, before);
      return {
        candles,
        hasMore: candles.length >= capped,
      };
    }
    if (provider === "bybit" || provider === "okx" || provider === "bitget") {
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
    const candles = await this.loadBinance(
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
      const candles = dedupeAscending(
        snapshot.candles.map((candle) => ({
          time: candle.time,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
          closed: true,
        })),
      );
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

  // ------------------------------------------------------------------ MT5
  private async loadMt5Page(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
    refresh?: boolean,
    options: LoadHistoryOptions = {},
  ): Promise<HistoryPageResult> {
    const cursor = before != null && before > 0 ? before : undefined;
    let snapshot = await getMt5History(
      {
        symbol,
        timeframe,
        limit,
        before: cursor,
        refresh,
      },
      {
        signal: options.signal,
      },
    );
    for (
      let attempt = 1;
      snapshot.candles.length === 0 &&
      !snapshot.lastError &&
      snapshot.hasMore !== false &&
      attempt < MT5_HISTORY_ATTEMPTS;
      attempt += 1
    ) {
      await delay(MT5_HISTORY_RETRY_DELAY_MS, options.signal);
      snapshot = await getMt5History(
        {
          symbol,
          timeframe,
          limit,
          before: cursor,
          refresh,
        },
        {
          signal: options.signal,
        },
      );
    }
    if (snapshot.candles.length === 0) {
      // A provider-reported end is a valid result for a left-pagination page.
      // Without that explicit bit, treat an empty MT5 response as retryable;
      // cold terminals can briefly return an empty window while history warms.
      if (cursor !== undefined && snapshot.hasMore === false && !snapshot.lastError) {
        return { candles: [], hasMore: false };
      }
      throw new Error(snapshot.lastError || `MT5 returned no history candles for ${symbol} ${timeframe}`);
    }
    if (snapshot.lastError && (cursor !== undefined || refresh)) {
      throw new Error(snapshot.lastError);
    }
    const authoritative = cursor !== undefined || isAuthoritativeMt5HistorySnapshot(snapshot);
    if (refresh && !authoritative) {
      throw new Error(mt5HistoryFreshnessError(snapshot, symbol, timeframe));
    }
    return {
      candles: dedupeAscending(
        snapshot.candles.map((candle) => ({
          time: candle.time,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
          closed: true,
        })),
      )
        .filter((candle) => cursor === undefined || candle.time < cursor)
        .slice(-limit),
      hasMore: snapshot.hasMore,
      authoritative,
      stale: snapshot.stale,
      refreshPending: snapshot.refreshPending,
      freshnessKnown: snapshot.freshnessKnown,
      lastBarTime: snapshot.lastBarTime,
      minimumFreshBarTime: snapshot.minimumFreshBarTime,
      refreshExhausted: snapshot.refreshExhausted,
    };
  }

  // ------------------------------------------------------------------ Binance
  private async loadBinance(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
    parentSignal?: AbortSignal,
    refresh?: boolean,
  ): Promise<MarketCandle[]> {
    const interval = TF_TO_BINANCE[timeframe];
    let endTime = before ? before * 1000 : undefined;
    let remaining = limit;
    let acc: MarketCandle[] = [];

    while (remaining > 0) {
      const batch = Math.min(remaining, BINANCE_PAGE);
      const url =
        `${BINANCE_KLINES}?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${batch}` +
        (endTime ? `&endTime=${endTime}` : "");
      const flightKey = JSON.stringify({
        endpoint: url,
        providerSymbol: symbol,
        timeframe,
        limit: batch,
        before: endTime ?? null,
        refresh: Boolean(refresh),
      });
      const rows = await this.binanceHistoryFlights.run(
        flightKey,
        parentSignal,
        async (flightSignal) => {
          const requestController = new AbortController();
          let timedOut = false;
          const forwardAbort = () => requestController.abort(flightSignal.reason);
          flightSignal.addEventListener("abort", forwardAbort, { once: true });
          // Close the narrow race between checking the signal and registering
          // the listener. One consumer cannot abort this controller directly;
          // the pool aborts it only after the final consumer leaves.
          if (flightSignal.aborted) forwardAbort();
          const timeout = setTimeout(() => {
            timedOut = true;
            requestController.abort(
              new DOMException("Binance history request timed out", "TimeoutError"),
            );
          }, this.binanceRequestTimeoutMs);
          try {
            const res = await fetch(url, { signal: requestController.signal });
            if (!res.ok) throw new Error(`Binance klines ${res.status} for ${symbol}`);
            const result = (await res.json()) as unknown;
            return Array.isArray(result) ? result : [];
          } catch (error) {
            if (timedOut) {
              throw new Error(
                `Binance klines request timed out after ${this.binanceRequestTimeoutMs}ms for ${symbol}`,
              );
            }
            throw error;
          } finally {
            clearTimeout(timeout);
            flightSignal.removeEventListener("abort", forwardAbort);
          }
        },
        (result) => result.map((row) => (Array.isArray(row) ? [...row] : row)),
      );
      if (!Array.isArray(rows) || rows.length === 0) break;

      const candles = rows.map((r) => {
        const row = r as [number, string, string, string, string, string, number?];
        return {
          time: Math.floor(Number(row[0]) / 1000),
          open: +row[1],
          high: +row[2],
          low: +row[3],
          close: +row[4],
          volume: +row[5],
          closed: (row[6] ?? Number(row[0]) + TF_SECONDS[timeframe] * 1000 - 1) < Date.now(),
        } satisfies MarketCandle;
      });

      acc = [...candles, ...acc];
      remaining -= candles.length;
      if (candles.length < batch) break;
      endTime = Number((rows[0] as unknown[])[0]) - 1;
    }

    return dedupeAscending(acc).slice(-limit);
  }

  // --------------------------------------------------------------- TwelveData
  private async loadTwelveData(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
  ): Promise<MarketCandle[]> {
    if (!TF_TO_TD[timeframe]) throw new Error(`Unsupported timeframe for TwelveData: ${timeframe}`);
    if (!this.tdKey) throw new Error("TwelveData API key missing (NEXT_PUBLIC_TWELVEDATA_API_KEY)");
    const params = new URLSearchParams({
      symbol,
      interval: TF_TO_TD[timeframe],
      outputsize: String(limit),
      order: "ASC",
      format: "JSON",
      apikey: this.tdKey,
    });
    if (before) params.set("end_date", isoFromSeconds(before));

    const res = await fetch(`${TWELVEDATA_TS}?${params.toString()}`);
    if (!res.ok) throw new Error(`TwelveData time_series ${res.status} for ${symbol}`);
    const data = (await res.json()) as {
      status?: string;
      message?: string;
      values?: Array<{
        datetime: string;
        open: string;
        high: string;
        low: string;
        close: string;
        volume?: string;
      }>;
    };
    if (data.status === "error") throw new Error(`TwelveData: ${data.message ?? "error"} (${symbol})`);
    if (!Array.isArray(data.values)) return [];

    const candles = data.values.map<MarketCandle>((v) => ({
      time: parseTwelveDataTime(v.datetime),
      open: +v.open,
      high: +v.high,
      low: +v.low,
      close: +v.close,
      volume: v.volume != null ? +v.volume : 0,
      closed: true,
    }));
    return dedupeAscending(candles).slice(-limit);
  }

  // ------------------------------------------------------------------ OANDA
  private async loadOanda(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
  ): Promise<MarketCandle[]> {
    if (!TF_TO_OANDA[timeframe]) throw new Error(`Unsupported timeframe for OANDA: ${timeframe}`);
    if (!this.oandaKey) throw new Error("OANDA API key missing (NEXT_PUBLIC_OANDA_API_KEY)");
    const granularity = TF_TO_OANDA[timeframe];
    if (!granularity) throw new Error(`Unsupported timeframe for OANDA: ${timeframe}`);

    const params = new URLSearchParams({
      granularity,
      count: String(limit),
      price: "MBA",
    });
    if (before) params.set("to", String(Math.floor(before)));

    const res = await fetch(
      `${this.oandaBase}/instruments/${encodeURIComponent(symbol)}/candles?${params.toString()}`,
      { headers: { Authorization: `Bearer ${this.oandaKey}` } },
    );
    if (!res.ok) throw new Error(`OANDA candles ${res.status} for ${symbol}`);
    const data = (await res.json()) as OandaCandlesResponse;
    if (!Array.isArray(data.candles)) return [];

    const candles: MarketCandle[] = data.candles.map((c) => {
      const ohlc = c.mid ?? c.bid ?? c.ask;
      const volumeRaw = Number(c.volume ?? 0);
      return {
        time: Math.floor(Date.parse(c.time) / 1000),
        open: ohlc ? +ohlc.o : 0,
        high: ohlc ? +ohlc.h : 0,
        low: ohlc ? +ohlc.l : 0,
        close: ohlc ? +ohlc.c : 0,
        volume: Number.isFinite(volumeRaw) ? volumeRaw : 0,
        closed: c.complete === false ? false : true,
      };
    });
    return dedupeAscending(candles).slice(-limit);
  }
}

// ---- helpers ----------------------------------------------------------------

/**
 * Re-express an MT5 base-window freshness threshold on the aggregated grid.
 *
 * The last aggregated bar always opens at or before the base page's last bar:
 * a 7m bucket may start up to six minutes earlier, and an incomplete current
 * bucket is dropped entirely. Copying the 1m `minimumFreshBarTime` unchanged
 * would therefore compare a 1m timestamp with a 7m bar open and mark a genuinely
 * fresh page stale. Shifting the threshold by the same offset as `lastBarTime`
 * preserves the base page's verdict without inventing freshness.
 */
function aggregateMinimumFreshBarTime(
  page: HistoryPageResult | undefined,
  aggregatedLastBarTime: number,
): number | undefined {
  if (!page) return undefined;
  const minimum = page.minimumFreshBarTime;
  if (
    page.freshnessKnown !== true ||
    typeof minimum !== "number" ||
    !Number.isFinite(minimum)
  ) {
    return minimum;
  }
  const baseLastBarTime = page.lastBarTime;
  if (typeof baseLastBarTime !== "number" || !Number.isFinite(baseLastBarTime)) {
    return minimum;
  }
  return minimum + (aggregatedLastBarTime - baseLastBarTime);
}

function dedupeAscending(candles: MarketCandle[]): MarketCandle[] {
  const map = new Map<number, MarketCandle>();
  for (const c of candles) map.set(c.time, c);
  return [...map.values()].sort((a, b) => a.time - b.time);
}

function parseTwelveDataTime(dt: string): number {
  const iso = dt.includes(" ") ? `${dt.replace(" ", "T")}Z` : `${dt}T00:00:00Z`;
  return Math.floor(Date.parse(iso) / 1000);
}

function isoFromSeconds(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 19).replace("T", " ");
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? Object.assign(new Error("Aborted"), { name: "AbortError" });
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(abortReason(signal));
      },
      { once: true },
    );
  });
}

// ---- singleton --------------------------------------------------------------
let singleton: HistoricalDataService | null = null;

export function getHistoricalDataService(opts?: HistoricalDataServiceOptions): HistoricalDataService {
  if (!singleton) singleton = new HistoricalDataService(opts);
  return singleton;
}

// ------------------------------------------------------------------ OANDA API types
interface OandaCandlesResponse {
  candles?: OandaCandle[];
}

interface OandaOhlc {
  o: string;
  h: string;
  l: string;
  c: string;
}

interface OandaCandle {
  time: string;
  complete?: boolean;
  volume?: number;
  mid?: OandaOhlc;
  bid?: OandaOhlc;
  ask?: OandaOhlc;
}
