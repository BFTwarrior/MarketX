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
import { fmtPrice } from "@/utils/format";
import type { Candle } from "@/types";

export function ChartPaneHud({
  symbol,
  exchange,
  provider,
  providerSymbol,
  timeframe,
  precision,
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
  last?: Candle;
  quote?: { bid?: number; ask?: number; last?: number };
  buySellButtonsVisible: boolean;
  onTrade: (side: "long" | "short", price: number) => void;
}) {
  const language = useAtomValue(appLanguageAtom);
  const theme = useAtomValue(themeAtom);
  const chartSettings = useAtomValue(chartSettingsAtom);
  const legend = last;
  const up = legend ? legend.close >= legend.open : true;
  const cleanSymbol = formatCleanSymbol(symbol, providerSymbol);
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
      style={{ color: tone.ink }}
    >
      <div className="flex items-center gap-1 text-[14px] leading-[18px]">
        <ExchangeLogo provider={provider} exchange={exchange} size={14} />
        <span className="font-normal tracking-[-0.01em]" style={{ color: tone.ink }}>{cleanSymbol}</span>
        {exchangeLabel && <span>·</span>}
        {exchangeLabel && <span>{exchangeLabel}</span>}
        <span>·</span>
        <span>{timeframe}</span>
      </div>
      {legend && (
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

