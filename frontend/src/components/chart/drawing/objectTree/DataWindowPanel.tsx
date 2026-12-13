"use client";

import { useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { useChartSeries } from "@/hooks/useChartSeries";
import { useCandles } from "@/hooks/useCandles";
import { marketQuoteAtom } from "@/store/marketDataStore";
import { activeChartSlotAtom } from "@/store/replayLayoutStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { ChartCandlestick, EyeOff } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import {
  candlesAtom,
  crosshairAtom,
  resolvedChartTimeZoneAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { timeframeShortLabel } from "@/components/toolbar/timeframeSelectorModel";
import {
  fmtChg,
  fmtChgPct,
  fmtWatchlistVolume,
  formatWatchlistTicker,
} from "@/components/watchlist/watchlistModel";
import type { Candle } from "@/types";
import { cn } from "@/utils/cn";
import { fmtPrice } from "@/utils/format";
import type { Translate } from "@/i18n/localization";
import {
  findPreviousDataWindowCandle,
  formatDataWindowDate,
  formatDataWindowTime,
  formatDataWindowInstrumentTitle,
  formatObjectTreeTimeframeLabel,
  selectDataWindowCandle,
} from "./dataWindowModel";

interface DataWindowRow {
  label: string;
  value: string;
  valueClass?: string;
}

export function DataWindowPanel() {
  const { t, language, locale } = useI18n();
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const slot = useAtomValue(activeChartSlotAtom);
  const retained = useAtomValue(candlesAtom);
  const live = useCandles(symbol, timeframe);
  const candles = useChartSeries(slot, live.length ? live : retained);
  const replay = useReplayClientProjection();
  const isReplay = replay.snapshot?.tracks.some((track) => track.slot === slot);
  const quote = useAtomValue(marketQuoteAtom(symbol));
  const crosshair = useAtomValue(crosshairAtom);
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const [showData, setShowData] = useState(true);

  const marketMeta = symbol ? getMarketSymbol(symbol) : undefined;
  const precision = marketMeta?.pricePrecision ?? 2;
  const displayTicker = formatWatchlistTicker(symbol || "—");
  const timeframeLabel = formatObjectTreeTimeframeLabel(
    timeframeShortLabel(timeframe, language),
    timeframe,
    language,
  );
  const instrumentTitle = formatDataWindowInstrumentTitle(
    displayTicker,
    timeframeLabel,
    marketMeta?.exchange,
  );

  const { targetCandle, previousCandle } = useMemo(() => {
    const target = selectDataWindowCandle(crosshair?.candle ?? null, candles, crosshair?.time);
    return {
      targetCandle: target,
      previousCandle: findPreviousDataWindowCandle(candles, target),
    };
  }, [candles, crosshair]);

  const rows = buildDataWindowRows(targetCandle, previousCandle, precision, t);
  if (targetCandle && !isReplay && quote && Number.isFinite(quote.change)) {
    rows.push({
      label: t("dataWindow.dayChange"),
      value: `${fmtChg(quote.change, precision)} (${fmtChgPct(quote.changePct)})`,
    });
  }
  const timestamp = crosshair?.time ?? targetCandle?.time;
  const intraday = /[tsmH]$/.test(timeframe);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2.5 pb-2 text-sm tabular-nums" data-data-window>
      <div className="flex h-[26px] items-center justify-between">
        <span className="text-ink-muted">{t("dataWindow.date")}</span>
        <span data-data-window-date>
          {targetCandle ? formatDataWindowDate(targetCandle.time, timeZone, locale) : "—"}
        </span>
      </div>
      {intraday && (
        <div className="flex h-[26px] items-center justify-between">
          <span className="text-ink-muted">{t("dataWindow.time")}</span>
          <span data-data-window-time>
            {timestamp == null ? "—" : formatDataWindowTime(timestamp, timeZone, /[st]$/.test(timeframe))}
          </span>
        </div>
      )}
      <div
        className="mt-2 flex h-11 items-center border-t border-terminal-border"
        data-data-window-instrument
      >
        <button
          type="button"
          aria-label={showData ? t("objectTree.hide") : t("objectTree.show")}
          aria-pressed={!showData}
          onClick={() => setShowData((visible) => !visible)}
          className="mr-3 flex h-[22px] w-[22px] shrink-0 items-center justify-center text-ink-muted hover:text-ink"
        >
          {showData ? <ChartCandlestick size={18} /> : <EyeOff size={16} />}
        </button>
        <span className="min-w-0 truncate text-[14px] font-medium text-ink">
          {instrumentTitle}
        </span>
      </div>

      {showData && (
        <div className="mt-0.5" data-data-window-values>
          {targetCandle ? (
            <DataWindowValueRows rows={rows} />
          ) : (
            <div className="flex h-[26px] items-center text-[14px] text-ink-faint">
              —
            </div>
          )}

        </div>
      )}
    </div>
  );
}

function buildDataWindowRows(
  target: Candle | null,
  previous: Candle | null,
  precision: number,
  translate: Translate,
): DataWindowRow[] {
  if (!target) return [];

  const referenceClose = previous?.close;
  const change = referenceClose == null ? null : target.close - referenceClose;
  const changePercent =
    change != null && referenceClose != null && referenceClose !== 0
      ? (change / referenceClose) * 100
      : null;
  const changeTone =
    change != null && change > 0 ? "text-bull" : change != null && change < 0 ? "text-bear" : "text-ink-muted";

  return [
    { label: translate("dataWindow.open"), value: fmtPrice(target.open, precision) },
    { label: translate("dataWindow.high"), value: fmtPrice(target.high, precision) },
    { label: translate("dataWindow.low"), value: fmtPrice(target.low, precision) },
    { label: translate("dataWindow.close"), value: fmtPrice(target.close, precision) },
    {
      label: translate("dataWindow.change"),
      value: change == null ? "—" : `${fmtChg(change, precision)} (${changePercent == null ? "—" : fmtChgPct(changePercent)})`,
      valueClass: changeTone,
    },
    {
      label: translate("dataWindow.volume"),
      value: fmtWatchlistVolume(target.volume),
    },
  ];
}

function DataWindowValueRows({ rows }: { rows: readonly DataWindowRow[] }) {
  return (
    <div className="space-y-0">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex h-[26px] items-center justify-between gap-3 text-[14px]"
        >
          <span className="truncate text-ink-muted">{row.label}</span>
          <span className={cn("font-mono tabular-nums text-ink", row.valueClass)}>
            {row.value}
          </span>
        </div>
      ))}
    </div>
  );
}
