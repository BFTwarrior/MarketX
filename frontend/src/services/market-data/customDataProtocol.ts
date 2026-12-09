import type { MarketCandle } from "@/types";
import { isRecord } from "../../utils/isRecord";

/** Quote fields shared by custom sources; symbol/change values are added by the client. */
export interface CustomQuote {
  last: number;
  /** Unix epoch milliseconds. */
  timestamp: number;
  prevClose?: number;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
  bid?: number;
  ask?: number;
}

export interface CustomDataPayload {
  candles: MarketCandle[];
  quote?: CustomQuote;
}

const QUOTE_OPTIONAL_FIELDS = [
  "prevClose",
  "open",
  "high",
  "low",
  "volume",
  "bid",
  "ask",
] as const;

function finiteNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${key} must be a finite number`);
  }
  return value;
}

function optionalFiniteNumber(
  record: Record<string, unknown>,
  key: string,
): number | undefined {
  if (!(key in record) || record[key] === undefined) return undefined;
  return finiteNumber(record, key);
}

function parseCandle(input: unknown): MarketCandle {
  if (!isRecord(input)) throw new TypeError("candle must be an object");
  const time = finiteNumber(input, "time");
  // Candle timestamps are seconds. Millisecond timestamps are rejected instead
  // of silently shifting a valid-looking bar into the distant future.
  if (!Number.isInteger(time) || time <= 0 || time >= 100_000_000_000) {
    throw new RangeError("candle time must be Unix seconds");
  }
  const open = finiteNumber(input, "open");
  const high = finiteNumber(input, "high");
  const low = finiteNumber(input, "low");
  const close = finiteNumber(input, "close");
  const volume = finiteNumber(input, "volume");
  if (high < Math.max(open, low, close) || low > Math.min(open, high, close)) {
    throw new RangeError("candle OHLC values are inconsistent");
  }
  if (input.closed !== undefined && typeof input.closed !== "boolean") {
    throw new TypeError("candle closed must be a boolean");
  }
  return {
    time,
    open,
    high,
    low,
    close,
    volume,
    ...(input.closed !== undefined ? { closed: input.closed } : {}),
  };
}

function parseQuote(input: unknown): CustomQuote {
  if (!isRecord(input)) throw new TypeError("quote must be an object");
  const last = finiteNumber(input, "last");
  const timestamp = finiteNumber(input, "timestamp");
  if (!Number.isInteger(timestamp) || timestamp < 100_000_000_000 || timestamp > 8_640_000_000_000_000) {
    throw new RangeError("quote timestamp must be Unix milliseconds");
  }
  const quote: CustomQuote = { last, timestamp };
  for (const key of QUOTE_OPTIONAL_FIELDS) {
    const value = optionalFiniteNumber(input, key);
    if (value !== undefined) quote[key] = value;
  }
  return quote;
}

/** Parse and normalize the custom HTTP source payload without provider-specific fields. */
export function parseCustomDataPayload(input: unknown): CustomDataPayload {
  if (!isRecord(input) || !Array.isArray(input.candles)) {
    throw new TypeError("response must contain a candles array");
  }
  const latestByTime = new Map<number, MarketCandle>();
  for (const raw of input.candles) {
    const candle = parseCandle(raw);
    // Provider order may be newest-first. For a repeated timestamp, the last
    // record in the response wins so the forming candle can replace an older one.
    latestByTime.set(candle.time, candle);
  }
  const candles = [...latestByTime.values()].sort((a, b) => a.time - b.time);
  const quote = input.quote === undefined ? undefined : parseQuote(input.quote);
  return { candles, ...(quote ? { quote } : {}) };
}
