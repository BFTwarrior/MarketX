"use client";

import { useMemo } from "react";
import { useAtom, useAtomValue } from "jotai";
import { useChartSeries } from "@/hooks/useChartSeries";
import { useCandles } from "@/hooks/useCandles";
import { useI18n } from "@/hooks/useI18n";
import { marketQuoteAtom } from "@/store/marketDataStore";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { activeChartSlotAtom, candleVisibilityAtom } from "@/store/replayLayoutStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { candlesAtom, crosshairAtom, resolvedChartTimeZoneAtom, symbolAtom, timeframeAtom } from "@/store/chartStore";
import { timeframeShortLabel } from "@/components/toolbar/timeframeSelectorModel";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { cn } from "@/utils/cn";
import { fmtPrice } from "@/utils/format";
import { barIndex, chartStatusPreviewAtom, dayChange, formatDelta, hudVolume } from "../../chartStatus";
import { heikinAshi } from "../../runtime/chartStyleTransforms";
import { SeriesEye, SeriesGlyph } from "./ObjectTreeControls";
import {
  formatDataWindowDate,
  formatDataWindowTime,
  formatDataWindowInstrumentTitle,
  formatObjectTreeTimeframeLabel,
} from "./dataWindowModel";

function windowChange(price: number, previous: number, precision: number) {
  const delta = formatDelta(price, previous, precision);
  return previous === 0 ? delta + " (—)" : delta;
}

function useWindowSeries() {
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const slot = useAtomValue(activeChartSlotAtom);
  const retained = useAtomValue(candlesAtom);
  const live = useCandles(symbol, timeframe);
  const replay = useReplayClientProjection();
  const track = replay.snapshot?.tracks.find(item => item.slot === slot);
  const isReplay = !!track;
  const series = useChartSeries(slot, live.length ? live : retained);
  const candles = track && !replay.barsByTrack[track.id]?.length ? [] : series;
  const quote = useAtomValue(marketQuoteAtom(symbol));
  const crosshair = useAtomValue(crosshairAtom);
  const market = useMarketSymbol(symbol);
  const saved = useAtomValue(chartSettingsAtom);
  const settings = useAtomValue(chartStatusPreviewAtom) ?? saved;
  const { style, body } = settings.symbol;
  const bars = useMemo(() => style === "heikinAshi" ? heikinAshi([...candles]) : candles, [candles, style]);
  const time = isReplay && !candles.length ? undefined : crosshair?.time ?? crosshair?.candle?.time;
  const index = barIndex(candles, time);
  // The legend falls back to the most recent bar in whitespace. Here a missing bar is blank.
  const target = time == null || bars[index]?.time === time ? bars[index] : undefined;
  const current = !isReplay && quote?.symbol === symbol ? quote : undefined;
  const daily = dayChange(candles, timeframe, market?.provider, current, !!isReplay);
  // OANDA supplies an opening price, not a previous close. Label this basis explicitly.
  const fromOpen = !daily && (market?.provider === "oanda" || symbol.startsWith("OANDA:")) &&
    current?.open && Number.isFinite(current.open) && Number.isFinite(current.last)
      ? { price: current.last, previous: current.open } : undefined;
  const precision = typeof settings.scales.precision === "number" ? settings.scales.precision : market?.pricePrecision ?? 2;
  return {
    symbol, timeframe, slot, market, target, daily, fromOpen, precision, body,
    previous: bars[index - 1]?.close, volume: candles[index]?.volume, timestamp: time ?? target?.time,
  };
}

export function DataWindowPanel() {
  const { t, language, locale } = useI18n();
  const series = useWindowSeries();
  const { slot, symbol, timeframe, market, timestamp, target } = series;
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const [visibility, setVisibility] = useAtom(candleVisibilityAtom);
  const visible = visibility[slot] !== false;
  const interval = formatObjectTreeTimeframeLabel(timeframeShortLabel(timeframe, language), timeframe, language);
  const title = formatDataWindowInstrumentTitle(symbol || "—", interval, market?.exchange);
  const tooltip = useHoverTooltip({ text: market?.name?.replace(/ · Binance Spot$/, "") || title, placement: "top" });
  const action = visible ? t("objectTree.hide") : t("objectTree.show");

  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-2 text-[14px] text-ink tabular-nums" data-data-window
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif' }}>
      <div className="border-b border-terminal-border px-4 py-2.5">
        <div className="flex h-[26px] items-center justify-between">
          <span>{t("dataWindow.date")}</span>
          <span data-data-window-date>{target ? formatDataWindowDate(target.time, timeZone, locale) : "—"}</span>
        </div>
        {/[tsmH]$/.test(timeframe) && (
          <div className="flex h-[26px] items-center justify-between">
            <span>{t("dataWindow.time")}</span>
            <span data-data-window-time>
              {timestamp == null ? "—" : formatDataWindowTime(timestamp, timeZone, /[st]$/.test(timeframe))}
            </span>
          </div>
        )}
      </div>
      <div className="group mt-1.5 px-4 pb-1 hover:bg-terminal-hover has-[:focus-visible]:bg-terminal-hover">
        <div className={cn("flex h-[38px] items-center gap-2", !visible && "text-[#b8b8b8] dark:text-ink-faint")} data-data-window-instrument>
          <span className="-translate-y-0.5"><SeriesGlyph /></span>
          <span className="min-w-0 flex-1 truncate font-medium">
            <span {...tooltip.triggerProps}>{title}</span>
            {tooltip.tooltipNode}
          </span>
          <SeriesEye
            visible={visible}
            label={action}
            tooltip={language === "zh" ? action + "数据" : action}
            onToggle={() => setVisibility(state => ({ ...state, [slot]: state[slot] === false }))}
          />
        </div>
        {visible && <DataWindowValues {...series} />}
      </div>
    </div>
  );
}

function DataWindowValues({ target, previous, daily, fromOpen, volume, precision, body }: ReturnType<typeof useWindowSeries>) {
  const { t } = useI18n();
  if (!target) return <div className="mt-1 h-[26px] text-ink-faint" data-data-window-values>—</div>;
  const color = target.close >= target.open ? body.up : body.down;
  const rows = (["open", "high", "low", "close"] as const).map(field => ({
    label: t(`dataWindow.${field}`), value: fmtPrice(target[field], precision), color,
  }));
  rows.push({
    label: t("dataWindow.change"),
    value: previous == null ? "—" : windowChange(target.close, previous, precision),
    color: previous == null ? "inherit" : target.close >= previous ? body.up : body.down,
  });
  rows.push({ label: t("dataWindow.volume"), value: volume == null ? "—" : hudVolume(volume), color });
  const change = daily ?? fromOpen;
  if (change) rows.push({
    label: daily ? t("dataWindow.dayChange") : t("dataWindow.change") + " (" + t("chart.ohlc.open") + ")",
    value: windowChange(change.price, change.previous, precision),
    color: change.price >= change.previous ? body.up : body.down,
  });
  return (
    <div className="mt-1" data-data-window-values>
      {rows.map(row => (
        <div key={row.label} className="flex h-[26px] items-center justify-between gap-3">
          <span className="truncate">{row.label}</span>
          <span style={{ color: row.color }}>{row.value}</span>
        </div>
      ))}
    </div>
  );
}
