"use client";

import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import type { Candle } from "@/types";
import { fmtPrice } from "@/utils/format";
import { chartColors } from "./chartTheme";
import { currentPriceMarkerIsUp } from "./chartVisualProfile";
import { recordChartPaintDrift } from "./chartPaintDiagnostics";
import { NativePriceMarker } from "./nativePriceMarker";
import type { CurrentPriceMarkerState } from "./priceChartModel";

/**
 * The current-price tag on the price axis.
 *
 * It paints through a Lightweight Charts primitive (`NativePriceMarker`) rather
 * than React, because it has to land on the exact series coordinate every frame
 * and stay in lock-step with pan/zoom. React only owns the static DOM skeleton
 * and the presentation data.
 */
export function CurrentPriceMarker({
  chart,
  series,
  readRenderedCandle,
  theme,
  marker,
  precision,
  symbol,
  showSymbolName,
  showPlusButton,
  onPlusClick,
}: {
  chart: IChartApi | null;
  series: ISeriesApi<"Candlestick"> | null;
  readRenderedCandle: () => Candle | null;
  theme: "light" | "dark";
  marker: CurrentPriceMarkerState;
  precision: number;
  symbol: string;
  showSymbolName: boolean;
  showPlusButton: boolean;
  onPlusClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const nativeRef = useRef<NativePriceMarker | null>(null);
  const presentationRef = useRef({ marker, precision, symbol, showSymbolName, theme });
  useLayoutEffect(() => {
    presentationRef.current = { marker, precision, symbol, showSymbolName, theme };
    nativeRef.current?.refresh();
  }, [marker, precision, symbol, showSymbolName, theme]);
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element || !chart || !series) return;
    const primitive = new NativePriceMarker(
      () => {
        const candle = readRenderedCandle();
        if (!candle) return null;
        const presentation = presentationRef.current;
        const colors = chartColors(presentation.theme);
        return {
          price: candle.close,
          priceText: fmtPrice(candle.close, presentation.precision),
          color: currentPriceMarkerIsUp(candle.close, candle.open) ? colors.bull : colors.bear,
          countdown: presentation.marker.countdown,
          symbolText: presentation.showSymbolName
            ? presentation.symbol.split(":").at(-1) ?? null
            : null,
          symbolBackground: colors.background,
          symbolColor: colors.axisText,
        };
      },
      (price) => series.priceToCoordinate(price),
      (source, y) => {
        element.style.visibility = y === null ? "hidden" : "";
        if (y !== null) element.style.top = `${y}px`;
        if (source) {
          const value = element.querySelector('[data-testid="current-price-value"]');
          if (value) value.textContent = source.priceText;
          const currentSymbol = presentationRef.current.symbol;
          element.setAttribute(
            "aria-label",
            `${currentSymbol} current price ${source.priceText}${source.countdown ? `. Next bar in ${source.countdown}` : ""}.`,
          );
          element.title = `${currentSymbol} · ${source.priceText}${source.countdown ? ` · Next bar: ${source.countdown}` : ""}`;
          element.querySelector("button")?.setAttribute("aria-label", `Add at ${source.priceText}`);
          element.style.setProperty("--current-price-marker-color", source.color);
        }
        if (process.env.NODE_ENV !== "production") {
          element.dataset.renderedBarTime = String(readRenderedCandle()?.time ?? "");
          element.dataset.projectedPrice = String(source?.price);
          element.dataset.projectedPriceY = String(y);
          if (y !== null) recordChartPaintDrift(chart);
        }
      },
    );
    nativeRef.current = primitive;
    series.attachPrimitive(primitive);
    return () => {
      nativeRef.current = null;
      series.detachPrimitive(primitive);
    };
  }, [chart, series, readRenderedCandle]);
  const formattedPrice = fmtPrice(marker.price, precision);
  const accessibleLabel = marker.countdown
    ? `${symbol} current price ${formattedPrice}. Next bar in ${marker.countdown}.`
    : `${symbol} current price ${formattedPrice}.`;

  return (
    <div
      ref={elementRef}
      data-testid="current-price-marker"
      data-projection-source="native-axis-canvas"
      data-price-scale-width={marker.priceScaleWidth}
      data-price-scale-position={marker.priceScalePosition}
      data-symbol={symbol}
      role="group"
      aria-label={accessibleLabel}
      className="tv-price-marker pointer-events-none absolute z-30 flex flex-col overflow-visible rounded-[3px] border-0 font-sans font-medium leading-none text-white shadow-none"
      style={{
        // The price row has to sit centred on the series coordinate, so the tag's
        // top is half that row above it, plus the optional symbol row. Row
        // heights are the ones in the classes below: symbol 14px, price 16px,
        // countdown 16px. Keep these two numbers in step with those classes —
        // they were previously tuned to an 18px price row and silently shifted
        // the tag 1.5px off centre when the row became 16px.
        transform: showSymbolName ? "translateY(-22px)" : "translateY(-8px)",
        ...(marker.priceScalePosition === "left" ? { left: 0 } : { right: 0 }),
        width: marker.priceScaleWidth,
        "--current-price-marker-color": marker.color,
        boxShadow: "none",
      } as unknown as CSSProperties}
      title={
        marker.countdown
          ? `${symbol} · ${formattedPrice} · Next bar: ${marker.countdown}`
          : `${symbol} · ${formattedPrice}`
      }
    >
      {showPlusButton && (
        <button
          type="button"
          aria-label={`Add at ${formattedPrice}`}
          title={`Add at ${formattedPrice}`}
          onClick={onPlusClick}
          className={`pointer-events-auto absolute top-1/2 flex size-[18px] -translate-y-1/2 items-center justify-center rounded-full border border-terminal-border bg-terminal-raised text-ink shadow-sm hover:bg-terminal-hover ${marker.priceScalePosition === "left" ? "-right-[22px]" : "-left-[22px]"}`}
        >
          +
        </button>
      )}
      {showSymbolName && (
        <div className="flex h-[14px] items-center justify-end overflow-hidden bg-terminal-raised px-1 text-[9px] font-medium uppercase tracking-wide text-ink-muted opacity-0">
          {symbol.split(":").at(-1)}
        </div>
      )}
      <div
        data-testid="current-price-value"
        className="flex h-[16px] items-center justify-start whitespace-nowrap px-2 text-[12px] font-medium tabular-nums opacity-0"
        style={{ backgroundColor: "var(--current-price-marker-color)" }}
      >
        {formattedPrice}
      </div>
      {marker.countdown && (
        <div
          data-testid="current-price-countdown"
          data-countdown={marker.countdown}
          className={`flex h-[16px] items-center justify-start whitespace-nowrap tabular-nums opacity-0 ${
            marker.countdown.includes("d ")
              ? "px-2 text-[12px] tracking-[-0.02em]"
              : "px-2 text-[12px]"
          }`}
          style={{
            backgroundColor: "var(--current-price-marker-color)",
          }}
        >
          {marker.countdown}
        </div>
      )}
    </div>
  );
}
