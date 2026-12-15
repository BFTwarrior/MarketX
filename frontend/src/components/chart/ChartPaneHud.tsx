"use client";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { translate } from "@/i18n/localization";
import { ExchangeLogo } from "./ExchangeLogo";
import { cleanExchangeName, formatCleanSymbol } from "./exchangeDisplay";
import { resolveChartPaneHudTone } from "./chartPaneHudColors";
import { resolveChartBackgroundColor } from "./settings/chartSettingsOptions";
import { fmtPrice, fmtVolume } from "@/utils/format";
import { chartSettingsCopy } from "./settings/chartSettingsCopy";
import type { Candle } from "@/types";

export function ChartPaneHud({
  symbol,
  exchange,
  provider,
  providerSymbol,
  timeframe,
  precision: sourcePrecision,
  description,
  candles,
  last,
  quote,
  buySellButtonsVisible,
  onTrade,
}: {
  symbol: string;
  exchange: string;
  provider?: string;
  providerSymbol?: string;
  timeframe: string;
  precision: number;
  description?: string;
  candles: readonly Candle[];
  last?: Candle;
  quote?: { bid?: number; ask?: number; last?: number };
  buySellButtonsVisible: boolean;
  onTrade: (side: "long" | "short", price: number) => void;
}) {
  const language = useAtomValue(appLanguageAtom);
  const theme = useAtomValue(themeAtom);
  const chartSettings = useAtomValue(chartSettingsAtom);
  const { status, scales } = chartSettings;
  const precision = typeof scales.precision === "number" ? scales.precision : sourcePrecision;
  const legend = last;
  const previous = legend && status.changeValuesVisible
    ? candles[candles.lastIndexOf(legend) - 1]?.close : undefined;
  const change = previous != null && legend ? legend.close - previous : undefined;
  const up = legend ? legend.close >= legend.open : true;
  const cleanSymbol = formatCleanSymbol(symbol, providerSymbol);
  const title = !description || status.titleMode === "symbol" || cleanSymbol === description
    ? cleanSymbol : status.titleMode === "full" ? cleanSymbol + " · " + description : description;
  const exchangeLabel = cleanExchangeName(exchange, provider);
  // The HUD is painted straight onto the chart canvas, so its ink follows the
  // configured background rather than the terminal theme. A light terminal can
  // still show a black canvas, and `text-ink` (15,15,15) was 1.10:1 there.
  const tone = resolveChartPaneHudTone(
    resolveChartBackgroundColor(chartSettings, theme),
  );

  return (
    <div
      data-chart-pane-hud
      className="chart-hud pointer-events-none absolute left-3 top-2 z-40 max-w-[calc(100%-5rem)] flex flex-wrap items-start gap-x-2 gap-y-1 overflow-hidden whitespace-nowrap rounded-none border-0 bg-transparent p-0 text-[12px] leading-[18px] shadow-none"
      style={{
        color: tone.ink,
        backgroundColor: status.backgroundVisible
          ? `color-mix(in srgb, ${resolveChartBackgroundColor(chartSettings, theme)} ${status.backgroundOpacity * 100}%, transparent)`
          : "transparent",
      }}
    >
      {status.logoVisible && <ExchangeLogo provider={provider} exchange={exchange} size={14} />}
      {status.titleVisible && (
        <div className="flex items-center gap-1 text-[14px] leading-[18px]">
          <span className="font-normal tracking-[-0.01em]">{title}</span>
          <span>·</span>
          <span>{timeframe}</span>
          {exchangeLabel && <><span>·</span><span>{exchangeLabel}</span></>}
        </div>
      )}
      {legend && status.valuesVisible && (
        <div
          className="flex items-center gap-1.5 text-[12px] font-normal leading-[18px]"
          style={{ color: up ? tone.bull : tone.bear }}
        >
          <span className="font-normal" style={{ color: tone.muted }}>{translate(language, "chart.ohlc.open")}</span>
          <span className="tabular">{fmtPrice(legend.open, precision)}</span>
          <span className="font-normal" style={{ color: tone.muted }}>{translate(language, "chart.ohlc.high")}</span>
          <span className="tabular">{fmtPrice(legend.high, precision)}</span>
          <span className="font-normal" style={{ color: tone.muted }}>{translate(language, "chart.ohlc.low")}</span>
          <span className="tabular">{fmtPrice(legend.low, precision)}</span>
          <span className="font-normal" style={{ color: tone.muted }}>{translate(language, "chart.ohlc.close")}</span>
          <span className="tabular">{fmtPrice(legend.close, precision)}</span>
        </div>
      )}
      {change != null && previous != null && (
        <span className="tabular" style={{ color: change >= 0 ? tone.bull : tone.bear }}>
          {change > 0 && "+"}{fmtPrice(change, precision)}
          {previous !== 0 && ` (${change > 0 ? "+" : ""}${(change / Math.abs(previous) * 100).toFixed(2)}%)`}
        </span>
      )}
      {status.volumeVisible && legend && Number.isFinite(legend.volume) && (
        <span>{chartSettingsCopy(language, "成交量")} {fmtVolume(legend.volume)}</span>
      )}
      {buySellButtonsVisible && (
        <div
          data-testid="chart-trade-buttons"
          className="pointer-events-none flex basis-full items-start gap-1 pt-0.5"
        >
          <button
            type="button"
            aria-label={`${translate(language, "chart.pane.sell")} ${quote?.bid != null ? fmtPrice(quote.bid, precision) : "—"}`}
            onClick={() => quote?.bid != null && onTrade("short", quote.bid)}
            className="pointer-events-auto flex h-[34px] min-w-[74px] flex-col items-center justify-center rounded-[6px] border border-bear bg-transparent px-2 text-[12px] leading-[14px] text-bear hover:bg-bear/10"
          >
            <span className="font-medium tabular-nums">{quote?.bid != null ? fmtPrice(quote.bid, precision) : "—"}</span>
            <span className="text-xs leading-[14px]">{translate(language, "chart.pane.sell")}</span>
          </button>
          <button
            type="button"
            aria-label={`${translate(language, "chart.pane.buy")} ${quote?.ask != null ? fmtPrice(quote.ask, precision) : "—"}`}
            onClick={() => quote?.ask != null && onTrade("long", quote.ask)}
            className="pointer-events-auto flex h-[34px] min-w-[74px] flex-col items-center justify-center rounded-[6px] border border-blue-500 bg-transparent px-2 text-[12px] leading-[14px] text-blue-500 hover:bg-blue-500/10"
          >
            <span className="font-medium tabular-nums">{quote?.ask != null ? fmtPrice(quote.ask, precision) : "—"}</span>
            <span className="text-xs leading-[14px]">{translate(language, "chart.pane.buy")}</span>
          </button>
        </div>
      )}
    </div>
  );
}

