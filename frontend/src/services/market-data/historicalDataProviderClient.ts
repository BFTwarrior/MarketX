import { TF_SECONDS, type MarketCandle, type Timeframe } from "@/types";
import { TF_TO_BINANCE, TF_TO_OANDA, TF_TO_TD } from "./historicalDataIntervals";
import { getMt5History } from "@/services/api/resources/mt5Api";
import {
  isAuthoritativeMt5HistorySnapshot,
  mt5HistoryFreshnessError,
} from "./mt5HistoryFreshness";
import { HistoryRequestFlightPool } from "./historyRequestFlight";
import {
  dedupeAscending,
  isoFromSeconds,
  parseTwelveDataTime,
  toClosedHistoryCandles,
} from "./historicalDataNormalization";
import type {
  HistoricalDataServiceOptions,
  HistoryPageResult,
  LoadHistoryOptions,
} from "./HistoricalDataService";

const BINANCE_KLINES = "https://data-api.binance.vision/api/v3/klines";
const TWELVEDATA_TS = "https://api.twelvedata.com/time_series";
const OANDA_PRACTICE = "https://api-fxpractice.oanda.com/v3";
const OANDA_LIVE = "https://api-fxtrade.oanda.com/v3";
const BINANCE_PAGE = 1000;
const DEFAULT_BINANCE_REQUEST_TIMEOUT_MS = 15_000;
const MT5_HISTORY_ATTEMPTS = 2;
const MT5_HISTORY_RETRY_DELAY_MS = 1500;

export class HistoricalDataProviderClient {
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

  shouldUseTwelveDataForOanda(): boolean {
    return !this.oandaKey && Boolean(this.tdKey);
  }

  // ------------------------------------------------------------------ MT5
  async loadMt5Page(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
    refresh?: boolean,
    options: LoadHistoryOptions = {},
  ): Promise<HistoryPageResult> {
    const cursor = before != null && before > 0 ? before : undefined;
    const snapshot = await this.loadMt5Snapshot(
      { symbol, timeframe, limit, before: cursor, refresh },
      options.signal,
    );
    return this.createMt5HistoryPage(snapshot, cursor, symbol, timeframe, limit, refresh);
  }

  private async loadMt5Snapshot(
    request: Parameters<typeof getMt5History>[0],
    signal?: AbortSignal,
  ) {
    let snapshot = await getMt5History(request, { signal });
    for (
      let attempt = 1;
      snapshot.candles.length === 0 &&
      !snapshot.lastError &&
      snapshot.hasMore !== false &&
      attempt < MT5_HISTORY_ATTEMPTS;
      attempt += 1
    ) {
      await delay(MT5_HISTORY_RETRY_DELAY_MS, signal);
      snapshot = await getMt5History(request, { signal });
    }
    return snapshot;
  }

  private createMt5HistoryPage(
    snapshot: Awaited<ReturnType<typeof getMt5History>>,
    cursor: number | undefined,
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    refresh?: boolean,
  ): HistoryPageResult {
    if (snapshot.candles.length === 0) {
      // A provider-reported end is a valid result for a left-pagination page.
      // Without that explicit bit, treat an empty MT5 response as retryable;
      // cold terminals can briefly return an empty window while history warms.
      if (cursor !== undefined && snapshot.hasMore === false && !snapshot.lastError) {
        return { candles: [], hasMore: false };
      }
      throw new Error(snapshot.lastError || "MT5 returned no history candles for " + symbol + " " + timeframe);
    }
    if (snapshot.lastError && (cursor !== undefined || refresh)) {
      throw new Error(snapshot.lastError);
    }
    const authoritative = cursor !== undefined || isAuthoritativeMt5HistorySnapshot(snapshot);
    if (refresh && !authoritative) {
      throw new Error(mt5HistoryFreshnessError(snapshot, symbol, timeframe));
    }
    return {
      candles: dedupeAscending(toClosedHistoryCandles(snapshot.candles))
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
  async loadBinance(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    before?: number,
    parentSignal?: AbortSignal,
    refresh?: boolean,
  ): Promise<MarketCandle[]> {
    let endTime = before ? before * 1000 : undefined;
    let remaining = limit;
    let acc: MarketCandle[] = [];

    while (remaining > 0) {
      const batch = Math.min(remaining, BINANCE_PAGE);
      const rows = await this.fetchBinancePage(
        symbol,
        timeframe,
        batch,
        endTime,
        refresh,
        parentSignal,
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

  private async fetchBinancePage(
    symbol: string,
    timeframe: Timeframe,
    batch: number,
    endTime: number | undefined,
    refresh: boolean | undefined,
    parentSignal: AbortSignal | undefined,
  ): Promise<unknown> {
    const interval = TF_TO_BINANCE[timeframe];
    const url = BINANCE_KLINES +
      "?symbol=" + encodeURIComponent(symbol) +
      "&interval=" + interval +
      "&limit=" + batch +
      (endTime ? "&endTime=" + endTime : "");
    const flightKey = JSON.stringify({
      endpoint: url,
      providerSymbol: symbol,
      timeframe,
      limit: batch,
      before: endTime ?? null,
      refresh: Boolean(refresh),
    });
    return this.binanceHistoryFlights.run(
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
          if (!res.ok) throw new Error("Binance klines " + res.status + " for " + symbol);
          const result = (await res.json()) as unknown;
          return Array.isArray(result) ? result : [];
        } catch (error) {
          if (timedOut) {
            throw new Error(
              "Binance klines request timed out after " + this.binanceRequestTimeoutMs + "ms for " + symbol,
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
  }

  // --------------------------------------------------------------- TwelveData
  async loadTwelveData(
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
  async loadOanda(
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
