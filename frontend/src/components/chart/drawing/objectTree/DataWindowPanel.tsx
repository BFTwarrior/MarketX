"use client";

import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { useI18n } from "@/hooks/useI18n";
import {
  activeIndicatorsAtom,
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
import type { Candle, IndicatorConfig } from "@/types";
import { cn } from "@/utils/cn";
import { fmtPrice } from "@/utils/format";

function formatBarTimestamp(unixSeconds: number, timeZone: string, language: string): string {
  if (!Number.isFinite(unixSeconds)) return "—";
  const date = new Date(unixSeconds * 1000);
  try {
    return new Intl.DateTimeFormat(language.startsWith("zh") ? "zh-CN" : "en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function resolvePreviousCandle(candles: readonly Candle[], target: Candle | null): Candle | null {
  if (!target || candles.length === 0) return null;
  const idx = candles.findIndex((c) => c.time === target.time);
  if (idx > 0) return candles[idx - 1];
  if (idx === -1 && candles.length >= 2) return candles[candles.length - 2];
  return null;
}

function indicatorDisplayTitle(indicator: IndicatorConfig): string {
  if (indicator.name?.trim()) return indicator.name.trim();
  const base = indicator.type.toUpperCase();
  return typeof indicator.length === "number" ? `${base} (${indicator.length})` : base;
}

/**
 * TradingView-aligned Data Window panel showing the hovered (or latest) bar
 * OHLCV values and currently attached chart indicators.
 */
export function DataWindowPanel() {
  const { t, language } = useI18n();
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const candles = useAtomValue(candlesAtom);
  const crosshair = useAtomValue(crosshairAtom);
  const activeIndicators = useAtomValue(activeIndicatorsAtom);
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);

  const marketMeta = symbol ? getMarketSymbol(symbol) : undefined;
  const precision = marketMeta?.pricePrecision ?? 2;
  const displayTicker = formatWatchlistTicker(symbol || "—");
  const tfLabel = timeframeShortLabel(timeframe, language);

  const { targetCandle, prevCandle } = useMemo(() => {
    const active = crosshair?.candle ?? candles[candles.length - 1] ?? null;
    return {
      targetCandle: active,
      prevCandle: resolvePreviousCandle(candles, active),
    };
  }, [candles, crosshair]);

  const refClose = prevCandle?.close ?? targetCandle?.open ?? 0;
  const change = targetCandle ? targetCandle.close - refClose : 0;
  const changePct = refClose !== 0 ? (change / refClose) * 100 : 0;
  const changeTone =
    change > 0 ? "text-bull" : change < 0 ? "text-bear" : "text-ink-muted";

  const rows: Array<{ label: string; value: string; valueClass?: string }> = targetCandle
    ? [
        {
          label: t("dataWindow.date"),
          value: formatBarTimestamp(targetCandle.time, timeZone, language),
          valueClass: "text-ink-muted",
        },
        {
          label: t("dataWindow.open"),
          value: fmtPrice(targetCandle.open, precision),
        },
        {
          label: t("dataWindow.high"),
          value: fmtPrice(targetCandle.high, precision),
        },
        {
          label: t("dataWindow.low"),
          value: fmtPrice(targetCandle.low, precision),
        },
        {
          label: t("dataWindow.close"),
          value: fmtPrice(targetCandle.close, precision),
        },
        {
          label: t("dataWindow.change"),
          value: `${fmtChg(change, precision)} (${fmtChgPct(changePct)})`,
          valueClass: changeTone,
        },
        {
          label: t("dataWindow.volume"),
          value: fmtWatchlistVolume(targetCandle.volume),
        },
      ]
    : [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2" data-data-window>
      <div className="mb-1.5 flex items-center justify-between border-b border-terminal-border pb-2">
        <span className="truncate text-[13px] font-semibold text-ink">
          {displayTicker}, {tfLabel}
        </span>
      </div>

      {targetCandle ? (
        <div className="divide-y divide-terminal-border/40">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex h-[30px] items-center justify-between gap-3 text-[13px]"
            >
              <span className="truncate text-ink-muted">{row.label}</span>
              <span className={cn("font-mono tabular-nums text-ink", row.valueClass)}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-8 text-center text-xs text-ink-faint">—</div>
      )}

      {activeIndicators.length > 0 && (
        <div className="mt-3 border-t border-terminal-border pt-2.5">
          <div className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
            {t("dataWindow.indicators")}
          </div>
          <div className="divide-y divide-terminal-border/40">
            {activeIndicators.map((indicator) => (
              <div
                key={indicator.id}
                className="flex h-[28px] items-center justify-between gap-2 text-[12px]"
              >
                <span className="flex min-w-0 items-center gap-2 truncate text-ink-muted">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: indicator.color || "#2962ff" }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{indicatorDisplayTitle(indicator)}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-ink-faint">
                  {indicator.visible ? "ON" : "OFF"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
