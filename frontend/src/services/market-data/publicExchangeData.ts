import type { MarketQuote, MarketSymbol } from "@/types";
export { fetchPublicExchangeCandles } from "./publicCandleHistory";
import { marketSymbolFromPublicSpot } from "./symbols";

import {
  API_BASE, BINANCE_INFO, asArray, asRecord, assertExchangeSuccess,
  fetchJson, numberValue, stringValue, exchangeTimeSeconds, type JsonRecord, type PublicExchangeId,
} from "./publicExchangeTransport";

export { PUBLIC_EXCHANGE_API_CATALOG, type PublicExchangeApiEntry, type PublicExchangeId } from "./publicExchangeTransport";

const CATALOG_ORDER: Record<string, number> = { USDT: 0, USDC: 1, BTC: 2, ETH: 3, EUR: 4 };


function buildExchangeSymbols(provider: PublicExchangeId, payload: unknown): MarketSymbol[] {
  const root = asRecord(payload);
  let entries: unknown[] = [];
  if (provider === "binance") entries = asArray(root?.symbols);
  if (provider === "bybit") entries = asArray(asRecord(root?.result)?.list);
  if (provider === "okx") entries = asArray(root?.data);
  if (provider === "bitget") entries = asArray(root?.data);
  if (provider === "gate") entries = asArray(payload);

  const symbols: MarketSymbol[] = [];
  for (const value of entries) {
    const row = asRecord(value);
    if (!row) continue;
    let providerSymbol = "";
    let base = "";
    let quote = "";
    let tickSize: string | number = "0.01";
    let online = true;
    let realityToken = false;

    if (provider === "binance") {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseAsset);
      quote = stringValue(row.quoteAsset);
      const priceFilter = asArray(row.filters)
        .map(asRecord)
        .find((filter) => filter?.filterType === "PRICE_FILTER");
      tickSize = stringValue(priceFilter?.tickSize) || "0.01";
      online = row.status === "TRADING" && row.isSpotTradingAllowed !== false;
    } else if (provider === "bybit") {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseCoin);
      quote = stringValue(row.quoteCoin);
      tickSize = stringValue(asRecord(row.priceFilter)?.tickSize) || "0.01";
      online = row.status === "Trading";
    } else if (provider === "okx") {
      providerSymbol = stringValue(row.instId);
      base = stringValue(row.baseCcy);
      quote = stringValue(row.quoteCcy);
      tickSize = stringValue(row.tickSz) || "0.01";
      online = row.instType === "SPOT" && row.state === "live";
    } else if (provider === "gate") {
      providerSymbol = stringValue(row.id);
      base = stringValue(row.base);
      quote = stringValue(row.quote);
      const precision = Number(row.precision);
      tickSize = Number.isInteger(precision) && precision >= 0
        ? precision === 0 ? "1" : `0.${"0".repeat(precision - 1)}1`
        : "0.01";
      online = stringValue(row.trade_status) === "tradable";
    } else {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseCoin);
      quote = stringValue(row.quoteCoin);
      const precision = Number(row.pricePrecision);
      tickSize = Number.isInteger(precision) && precision >= 0
        ? precision === 0 ? "1" : `0.${"0".repeat(precision - 1)}1`
        : "0.01";
      online = stringValue(row.category).toUpperCase() === "SPOT" && stringValue(row.status).toLowerCase() === "online";
      realityToken = stringValue(row.isReality).toLowerCase() === "yes";
    }

    if (!online || !providerSymbol || !base || !quote) continue;
    symbols.push(marketSymbolFromPublicSpot(provider, providerSymbol, base, quote, tickSize, realityToken));
  }

  return symbols.sort((left, right) =>
    (CATALOG_ORDER[left.quote ?? ""] ?? 99) - (CATALOG_ORDER[right.quote ?? ""] ?? 99) ||
    left.providerSymbol.localeCompare(right.providerSymbol),
  );
}

async function loadExchangeSymbols(provider: PublicExchangeId): Promise<MarketSymbol[]> {
  let url: string;
  if (provider === "binance") {
    url = BINANCE_INFO;
  } else if (provider === "bybit") {
    url = `${API_BASE.bybit}/v5/market/instruments-info?category=spot`;
  } else if (provider === "okx") {
    url = `${API_BASE.okx}/api/v5/public/instruments?instType=SPOT`;
  } else if (provider === "gate") {
    url = `${API_BASE.gate}/api/v4/spot/currency_pairs`;
  } else {
    url = `${API_BASE.bitget}/api/v3/market/instruments?category=SPOT`;
  }
  const payload = await fetchJson(url);
  assertExchangeSuccess(provider, payload);
  return buildExchangeSymbols(provider, payload);
}

export const PUBLIC_VENUES = ["binance", "bybit", "okx", "bitget", "gate"] as const;
const catalogTtl = 15 * 60_000;
const catalogs = new Map<PublicExchangeId, { symbols: Promise<MarketSymbol[]>; expires: number }>();

function catalogFor(provider: PublicExchangeId): Promise<MarketSymbol[]> {
  const cached = catalogs.get(provider);
  if (cached && Date.now() < cached.expires) return cached.symbols;
  const symbols = loadExchangeSymbols(provider);
  const entry = { symbols, expires: Infinity };
  catalogs.set(provider, entry);
  const forget = () => {
    if (catalogs.get(provider) === entry) catalogs.delete(provider);
  };
  void symbols.then(rows => {
    if (rows.length) entry.expires = Date.now() + catalogTtl;
    else forget();
  }, forget);
  return symbols;
}

/** Share only in-flight and successful venue requests. A partial failure remains retryable. */
export async function fetchPublicSpotCatalog(): Promise<MarketSymbol[]> {
  const results = await Promise.allSettled(PUBLIC_VENUES.map(catalogFor));
  return results.flatMap(result => result.status === "fulfilled" ? result.value : []);
}

interface RawQuote {
  providerSymbol: string;
  quote: Omit<MarketQuote, "symbol">;
}

function quoteFromRow(provider: PublicExchangeId, row: JsonRecord): RawQuote | null {
  const providerSymbol = stringValue(
    provider === "okx" ? row.instId : provider === "gate" ? row.currency_pair : row.symbol,
  ).toUpperCase();
  if (!providerSymbol) return null;

  // Gate's ticker has no open price, only the 24h change percentage; the open
  // is recovered from it so change/changePct stay consistent.
  if (provider === "gate") {
    const last = numberValue(row.last);
    if (!(last > 0)) return null;
    const changePct = numberValue(row.change_percentage);
    const open = changePct > -100 ? last / (1 + changePct / 100) : 0;
    return {
      providerSymbol,
      quote: {
        last,
        change: open > 0 ? last - open : 0,
        changePct: open > 0 ? (last - open) / open * 100 : changePct,
        open: open || undefined,
        high: numberValue(row.high_24h) || undefined,
        low: numberValue(row.low_24h) || undefined,
        volume: numberValue(row.base_volume),
        quoteVolume24h: numberValue(row.quote_volume),
        bid: numberValue(row.highest_bid) || undefined,
        ask: numberValue(row.lowest_ask) || undefined,
        timestamp: Date.now(),
      },
    };
  }

  const last = numberValue(provider === "okx" ? row.last : row.lastPrice);
  const open = numberValue(
    provider === "binance"
      ? row.openPrice
      : provider === "bybit"
        ? row.prevPrice24h
        : provider === "okx"
          ? row.open24h
          : row.openPrice24h,
  );
  if (!(last > 0)) return null;
  // Binance Spot names its 24h fields without the suffix the others use
  // (`highPrice`, `lowPrice`, `volume`).
  const high = numberValue(
    provider === "binance" ? row.highPrice
      : provider === "bybit" ? row.highPrice24h
        : provider === "okx" ? row.high24h : row.highPrice24h,
  );
  const low = numberValue(
    provider === "binance" ? row.lowPrice
      : provider === "bybit" ? row.lowPrice24h
        : provider === "okx" ? row.low24h : row.lowPrice24h,
  );
  const volume = numberValue(
    provider === "binance" ? row.volume : provider === "okx" ? row.vol24h : row.volume24h,
  );
  const turnover = provider === "binance" ? row.quoteVolume
    : provider === "okx" ? row.volCcy24h : row.turnover24h;
  const quoteVolume24h = provider === "bitget" && row.platformTurnover24h != null
    ? numberValue(row.platformTurnover24h)
    : numberValue(turnover) || volume * last;
  const bid = numberValue(
    provider === "binance" ? row.bidPrice
      : provider === "okx" ? row.bidPx : row.bid1Price || row.bidPrice,
  );
  const ask = numberValue(
    provider === "binance" ? row.askPrice
      : provider === "okx" ? row.askPx : row.ask1Price || row.askPrice,
  );
  const timestamp = numberValue(provider === "binance" ? row.closeTime : provider === "okx" || provider === "bitget" ? row.ts : 0) || Date.now();
  const change = provider === "binance" ? numberValue(row.priceChange) : open > 0 ? last - open : 0;
  const changePct = provider === "binance"
    ? numberValue(row.priceChangePercent)
    : open > 0
      ? change / open * 100
      : numberValue(row.price24hPcnt) * (provider === "bybit" || provider === "bitget" ? 100 : 1);
  return {
    providerSymbol,
    quote: {
      last,
      change,
      changePct,
      open: open || undefined,
      high: high || undefined,
      low: low || undefined,
      volume,
      quoteVolume24h,
      bid: bid || undefined,
      ask: ask || undefined,
      timestamp,
    },
  };
}

/** One unauthenticated bulk ticker request per exchange, normalized for registered symbols. */
export async function fetchPublicExchangeQuotes(
  provider: PublicExchangeId,
  symbols: readonly MarketSymbol[],
  signal?: AbortSignal,
): Promise<Map<string, MarketQuote>> {
  const url = provider === "binance"
    ? "https://data-api.binance.vision/api/v3/ticker/24hr"
    : provider === "bybit"
      ? API_BASE.bybit + "/v5/market/tickers?category=spot"
      : provider === "okx"
        ? API_BASE.okx + "/api/v5/market/tickers?instType=SPOT"
        : provider === "gate"
          ? API_BASE.gate + "/api/v4/spot/tickers"
          : API_BASE.bitget + "/api/v3/market/tickers?category=SPOT";
  const rawPayload = await fetchJson(url, signal);
  assertExchangeSuccess(provider, rawPayload);
  const payload = asRecord(rawPayload);
  const rows = provider === "binance" || provider === "gate"
    ? asArray(rawPayload)
    : provider === "bybit"
      ? asArray(asRecord(payload?.result)?.list)
      : asArray(payload?.data);
  const wanted = new Map(symbols.map((symbol) => [symbol.providerSymbol.toUpperCase(), symbol.id]));
  const quotes = new Map<string, MarketQuote>();
  for (const value of rows) {
    const row = asRecord(value);
    if (!row) continue;
    const normalized = quoteFromRow(provider, row);
    if (!normalized) continue;
    const id = wanted.get(normalized.providerSymbol);
    if (!id) continue;
    quotes.set(id, { ...normalized.quote, symbol: id });
  }
  return quotes;
}

/** Sum the latest 30 complete UTC daily candles in quote-currency turnover. */
export async function fetchPublicSpot30dTurnover(
  provider: PublicExchangeId,
  symbol: string,
  signal?: AbortSignal,
): Promise<number> {
  const params = new URLSearchParams();
  let url: string;
  if (provider === "binance") {
    params.set("symbol", symbol);
    params.set("interval", "1d");
    params.set("limit", "31");
    url = "https://data-api.binance.vision/api/v3/klines?" + params.toString();
  } else if (provider === "bybit") {
    params.set("category", "spot");
    params.set("symbol", symbol);
    params.set("interval", "D");
    params.set("limit", "31");
    url = API_BASE.bybit + "/v5/market/kline?" + params.toString();
  } else if (provider === "okx") {
    params.set("instId", symbol);
    params.set("bar", "1D");
    params.set("limit", "31");
    url = API_BASE.okx + "/api/v5/market/candles?" + params.toString();
  } else if (provider === "gate") {
    params.set("currency_pair", symbol);
    params.set("interval", "1d");
    params.set("limit", "31");
    url = API_BASE.gate + "/api/v4/spot/candlesticks?" + params.toString();
  } else {
    params.set("category", "SPOT");
    params.set("symbol", symbol);
    params.set("interval", "1D");
    params.set("limit", "31");
    url = API_BASE.bitget + "/api/v3/market/candles?" + params.toString();
  }

  const payload = await fetchJson(url, signal);
  assertExchangeSuccess(provider, payload);
  const root = asRecord(payload);
  const rows = provider === "binance" || provider === "gate"
    ? asArray(payload)
    : provider === "bybit"
      ? asArray(asRecord(root?.result)?.list)
      : asArray(root?.data);
  const utcToday = Math.floor(Date.now() / 86_400_000) * 86_400_000;
  const earliest = utcToday - 30 * 86_400_000;
  const complete = rows
    .filter((value): value is unknown[] =>
      Array.isArray(value) && value.length >= (provider === "binance" || provider === "okx" ? 8 : 7),
    )
    .map((row) => {
      const time = exchangeTimeSeconds(provider, row[0]) * 1000;
      // Gate's row is [time, quote volume, close, high, low, open, base volume].
      const rawTurnover = numberValue(
        provider === "gate" ? row[1] : provider === "binance" || provider === "okx" ? row[7] : row[6],
      );
      const close = numberValue(provider === "gate" ? row[2] : row[4]);
      const baseVolume = numberValue(provider === "gate" ? row[6] : row[5]);
      return {
        time,
        turnover: rawTurnover > 0 ? rawTurnover : close * baseVolume,
      };
    })
    .filter((day) => day.time >= earliest && day.time < utcToday && day.turnover >= 0)
    .sort((left, right) => left.time - right.time);
  const byTime = new Map(complete.map(day => [day.time, day.turnover]));
  return [...byTime.values()].slice(-30).reduce((sum, value) => sum + value, 0);
}
