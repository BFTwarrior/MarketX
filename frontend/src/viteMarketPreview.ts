export const BINANCE_ETHUSDT_PREVIEW_SYMBOL = "BINANCE:ETHUSDT";
export const BINANCE_ETHUSDT_PREVIEW_TIMEFRAME = "15m";

export function isViteBinancePreviewEnabled(): boolean {
  return import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get("marketxPreview") ===
      "binance-ethusdt";
}

export function isViteBinancePreviewSeries(
  symbol: string,
  timeframe: string,
): boolean {
  return isViteBinancePreviewEnabled() &&
    symbol === BINANCE_ETHUSDT_PREVIEW_SYMBOL &&
    timeframe === BINANCE_ETHUSDT_PREVIEW_TIMEFRAME;
}

export function shouldDisplayPreviewPaneCandles(
  workspaceReady: boolean,
  symbol: string,
  timeframe: string,
  candleCount: number,
): boolean {
  return workspaceReady ||
    (candleCount > 0 && isViteBinancePreviewSeries(symbol, timeframe));
}
