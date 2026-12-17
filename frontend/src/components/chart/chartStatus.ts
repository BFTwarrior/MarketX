import type { Candle, MarketQuote } from "@/types";
import { timeframeSeconds, parseTimeframe } from "@/types/timeframe";
import { atom } from "jotai";
import type { ChartSettings, ChartTitleMode } from "@/store/chartSettingsModel";
import { fmtPrice, fmtVolume } from "@/utils/format";
import { formatCleanSymbol } from "./exchangeDisplay";

// A draft may update the legend while the dialog is open. Only Apply persists it.
export const chartStatusPreviewAtom = atom<ChartSettings | null>(null);

export const dayChangeAvailableAtom = atom<Record<number, boolean>>({});
export const STATUS_MENU_EVENT = "marketx:status-menu";

export function hudTitle(symbol: string, native: string | undefined, description: string | undefined, mode: ChartTitleMode) {
  const canonical = formatCleanSymbol(symbol);
  const code = /\.P$/i.test(canonical) ? canonical : formatCleanSymbol(symbol, native);
  const name = description?.replace(/ · Binance Spot$/, "").trim();
  if (!name || name === code || mode === "symbol") return code;
  return mode === "full" ? name + " · " + code : name;
}

export function hudInterval(timeframe: string, language: string) {
  const interval = parseTimeframe(timeframe);
  if (!interval) return timeframe;
  const { value, unit } = interval;
  if (unit === "m") return String(value);
  if (!language.startsWith("zh")) return timeframe;
  const units = language === "zh-TW"
    ? { s: "秒", H: "小時", D: "天", W: "週", M: "月", t: "T" }
    : { s: "秒", H: "小时", D: "天", W: "周", M: "月", t: "T" };
  return value + units[unit];
}

export function barIndex(bars: readonly Candle[], time?: number | null) {
  let left = 0;
  let right = bars.length - 1;
  if (time == null || time === bars[right]?.time) return right;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (bars[mid].time === time) return mid;
    if (bars[mid].time < time) left = mid + 1;
    else right = mid - 1;
  }
  return bars.length - 1;
}

export type DayChange = { price: number; previous: number };

export function dayChange(
  bars: readonly Candle[], timeframe: string, provider: string | undefined,
  quote: Partial<Pick<MarketQuote, "prevClose" | "last">> | undefined, replay: boolean,
): DayChange | undefined {
  const latest = bars.at(-1);
  if (!latest || !Number.isFinite(latest.close)) return;
  const seconds = timeframeSeconds(timeframe);
  // Rolling 24h ticker deltas and the prior trading day's close are different.
  if (["binance", "bybit", "okx", "bitget", "gate"].includes(provider ?? "")) {
    if (!seconds || 86400 % seconds !== 0) return;
    const midnight = latest.time - latest.time % 86400;
    const index = barIndex(bars, midnight);
    const prior = bars[index - 1];
    if (bars[index].time !== midnight || prior?.time !== midnight - seconds || !Number.isFinite(prior.close)) return;
    return { price: latest.close, previous: prior.close };
  }
  // The previous daily bar is session-aware, even across weekends or holidays.
  const previous = bars.at(-2)?.close;
  if (timeframe === "1D" && previous != null && Number.isFinite(previous)) return { price: latest.close, previous };
  if (!replay && quote?.last != null && quote.prevClose != null &&
    Number.isFinite(quote.last) && Number.isFinite(quote.prevClose)) {
    return { price: quote.last, previous: quote.prevClose };
  }
}

export function formatDelta(price: number, previous: number, precision: number) {
  const diff = price - previous;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  const value = sign + fmtPrice(Math.abs(diff), precision);
  if (!previous) return value;
  return value + " (" + sign + Math.abs(diff / previous * 100).toFixed(2) + "%)";
}

export function hudVolume(volume: number) {
  return Math.abs(volume) >= 1e3 ? fmtVolume(volume) : String(Number(volume.toFixed(2)));
}
