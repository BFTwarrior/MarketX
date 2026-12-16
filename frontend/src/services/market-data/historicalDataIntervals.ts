/** Unified Timeframe → Binance interval. */
import type { Timeframe } from "@/types";

export const TF_TO_BINANCE: Record<Timeframe, string> = {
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
export const TF_TO_TD: Record<Timeframe, string> = {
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
export const TF_TO_OANDA: Record<Timeframe, string> = {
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
