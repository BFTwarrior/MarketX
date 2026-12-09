import { useEffect, useState } from "react";
import { getDefaultStore } from "jotai";
import type { Candle } from "@/types";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import { registerPublicSpotSymbol } from "@/services/market-data/symbols";
import { getMarketDataState } from "@/store/marketDataStore";
import {
  setCandlesAtom,
  setLoadingAtom,
  setSymbolAtom,
  setTimeframeAtom,
} from "@/store/chartStore";
import { logAtom } from "@/store/uiStore";
import {
  BINANCE_ETHUSDT_PREVIEW_TIMEFRAME,
  isViteBinancePreviewEnabled,
} from "./viteMarketPreview";

const HISTORY_LIMIT = 100;

/** Loads real Binance bars only for an explicit Vite development preview URL. */
export function ViteBinancePreview() {
  const enabled = isViteBinancePreviewEnabled();
  const [status, setStatus] = useState(enabled ? "Loading Binance ETHUSDT 15m candles." : "");

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    const store = getDefaultStore();
    const symbol = registerPublicSpotSymbol("binance", "ETHUSDT").id;
    store.set(setSymbolAtom, symbol);
    store.set(setTimeframeAtom, BINANCE_ETHUSDT_PREVIEW_TIMEFRAME);
    store.set(setLoadingAtom, true);

    void getHistoricalDataService()
      .loadHistoryPage(
        { symbol, timeframe: BINANCE_ETHUSDT_PREVIEW_TIMEFRAME, limit: HISTORY_LIMIT, refresh: true },
        { signal: controller.signal },
      )
      .then((page) => {
        if (controller.signal.aborted) return;
        if (page.candles.length === 0) {
          throw new Error("Binance returned no ETHUSDT candles for the preview.");
        }

        getMarketDataState().replaceCandles(
          symbol,
          BINANCE_ETHUSDT_PREVIEW_TIMEFRAME,
          page.candles,
        );
        const candles: Candle[] = page.candles.map(
          ({ time, open, high, low, close, volume }) => ({
            time,
            open,
            high,
            low,
            close,
            volume,
          }),
        );
        store.set(setCandlesAtom, candles);
        setStatus(
          `Loaded ${candles.length} Binance ETHUSDT ${BINANCE_ETHUSDT_PREVIEW_TIMEFRAME} candles.`,
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setStatus("Binance ETHUSDT preview failed: " + message);
        store.set(setLoadingAtom, false);
        store.set(
          logAtom,
          "error",
          "Binance ETHUSDT preview failed to load: " + message,
        );
      });

    return () => controller.abort();
  }, [enabled]);

  return enabled ? (
    <div role="status" data-testid="vite-binance-preview-status" className="sr-only">
      {status}
    </div>
  ) : null;
}
