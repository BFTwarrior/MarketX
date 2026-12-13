import type { Candle } from "../../../../types";

const EMPTY_VALUE = "—";

function formatTicker(symbol: string): string {
  const ticker = symbol.trim().replace(/^[A-Za-z0-9._-]+:/, "");
  return ticker || EMPTY_VALUE;
}

function formatExchange(exchange: string | undefined): string {
  return exchange?.trim().replace(/\s+Spot$/i, "") ?? "";
}

export function formatObjectTreeTimeframeLabel(
  label: string,
  timeframe: string,
  language: string,
): string {
  if (/^\d+m$/.test(timeframe)) return timeframe.slice(0, -1);
  if (language.startsWith("zh") && timeframe === "1D" && label === "天") {
    return "1天";
  }
  return label;
}

export function formatObjectTreeChartTitle(
  symbol: string,
  timeframeLabel: string,
  exchange: string | undefined,
): string {
  const ticker = formatTicker(symbol);
  const venue = formatExchange(exchange);
  const instrument = venue ? `${ticker} · ${venue}` : ticker;
  return timeframeLabel ? `${instrument}, ${timeframeLabel}` : instrument;
}

export function formatDataWindowInstrumentTitle(
  symbol: string,
  timeframeLabel: string,
  exchange: string | undefined,
): string {
  const ticker = formatTicker(symbol);
  const venue = formatExchange(exchange);
  const parts = [ticker, timeframeLabel, venue].filter(Boolean);
  return parts.join(" · ");
}

export function formatDataWindowDate(
  unixSeconds: number,
  timeZone: string,
  locale: string,
): string {
  if (!Number.isFinite(unixSeconds)) return EMPTY_VALUE;

  const date = new Date(unixSeconds * 1000);
  if (!Number.isFinite(date.valueOf())) return EMPTY_VALUE;
  const parts = dateParts(date, timeZone, locale) ?? dateParts(date, "UTC", locale);
  if (!parts) return date.toISOString().slice(0, 10);

  const { weekday, year, month, day } = parts;
  return `${weekday} ${year}-${month}-${day}`;
}

export function formatDataWindowTime(
  unixSeconds: number,
  timeZone: string,
  seconds: boolean,
): string {
  const options: Intl.DateTimeFormatOptions = {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    second: seconds ? "2-digit" : undefined,
  };
  const date = new Date(unixSeconds * 1000);
  if (!Number.isFinite(date.valueOf())) return EMPTY_VALUE;
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(date);
  }
}

function dateParts(
  date: Date,
  timeZone: string,
  locale: string,
): Record<string, string> | null {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    return Object.fromEntries(
      parts
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value]),
    );
  } catch {
    return null;
  }
}

export function selectDataWindowCandle(
  crosshairCandle: Candle | null,
  candles: readonly Candle[],
  crosshairTime?: number | null,
): Candle | null {
  if (crosshairCandle) return crosshairCandle;
  if (crosshairTime != null) {
    return candles.find((candle) => candle.time === crosshairTime) ?? null;
  }
  return candles[candles.length - 1] ?? null;
}

export function findPreviousDataWindowCandle(
  candles: readonly Candle[],
  target: Candle | null,
): Candle | null {
  if (!target || candles.length === 0) return null;

  const index = candles.findIndex((candle) => candle.time === target.time);
  if (index > 0) return candles[index - 1];
  return null;
}
