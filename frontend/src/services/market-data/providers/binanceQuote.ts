import type { MarketDataEvent } from "@/types";

/** The mini ticker omits the absolute and relative changes sent by the full stream. */
export function normalizeBinanceQuote(symbol: string, frame: Record<string, unknown>): MarketDataEvent {
  const mini = frame.e === "24hrMiniTicker";
  const open = Number(frame.o);
  const last = Number(frame.c);
  const change = mini ? last - open : Number(frame.p);
  const changePct = mini ? (open ? change / open * 100 : 0) : Number(frame.P);
  return {
    type: "quote", provider: "binance", symbol,
    quote: {
      symbol, open, last, change, changePct,
      high: Number(frame.h),
      low: Number(frame.l),
      // A rolling ticker reference price is not the previous daily candle close.
      volume: Number(frame.v),
      timestamp: Number(frame.E) || Date.now(),
    },
  };
}
