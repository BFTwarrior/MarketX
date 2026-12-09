"use client";

import { useEffect, useRef, useState } from "react";
import type { IChartApi } from "lightweight-charts";
import type { Candle } from "@/types";
import { useI18n } from "@/hooks/useI18n";
import {
  CHART_VALUE_TOOLTIP_LONG_PRESS_MS,
  didLongPressMoveTooFar,
} from "./chartValueTooltipModel";

type Props = {
  container: HTMLElement | null;
  chart: IChartApi | null;
  candles: readonly Candle[];
  enabled: boolean;
  cursorMode: boolean;
};

export function ChartValueTooltip({ container, chart, candles, enabled, cursorMode }: Props) {
  const { t } = useI18n();
  const [tip, setTip] = useState<{ x: number; y: number; width: number; height: number; candle: Candle } | null>(null);
  const currentCandles = useRef(candles);
  useEffect(() => { currentCandles.current = candles; }, [candles]);

  useEffect(() => {
    setTip(null);
    if (!container || !chart || !enabled || !cursorMode) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start: { x: number; y: number } | undefined;
    let pointerId: number | undefined;

    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      start = undefined;
      pointerId = undefined;
      setTip(null);
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      clear();
      start = { x: event.clientX, y: event.clientY };
      pointerId = event.pointerId;
      timer = setTimeout(() => {
        if (!start) return;
        const rect = container.getBoundingClientRect();
        const x = start.x - rect.left;
        const y = start.y - rect.top;
        const leftScale = chart.priceScale("left").width();
        const rightScale = chart.priceScale("right").width();
        if (x < leftScale || x >= rect.width - rightScale || y >= rect.height - chart.timeScale().height()) return;
        const time = chart.timeScale().coordinateToTime(x - leftScale);
        if (time == null) return;
        const candle = currentCandles.current.find((item) => item.time === Number(time));
        if (candle) setTip({ x, y, width: rect.width, height: rect.height, candle });
      }, CHART_VALUE_TOOLTIP_LONG_PRESS_MS);
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== pointerId) return;
      if (didLongPressMoveTooFar(start, { x: event.clientX, y: event.clientY })) {
        clear();
      }
    };
    const up = (event: PointerEvent) => { if (event.pointerId === pointerId) clear(); };
    const cancel = () => clear();

    container.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      if (timer) clearTimeout(timer);
      container.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
    };
  }, [container, chart, enabled, cursorMode]);

  if (!tip) return null;
  const rows = [
    [t("chart.ohlc.open"), tip.candle.open],
    [t("chart.ohlc.high"), tip.candle.high],
    [t("chart.ohlc.low"), tip.candle.low],
    [t("chart.ohlc.close"), tip.candle.close],
  ] as const;
  return (
    <div aria-live="polite" data-testid="chart-value-tooltip" className="pointer-events-none absolute z-40 rounded bg-neutral-900/95 px-2 py-1 text-xs text-white shadow" style={{
      ...(tip.width - tip.x < 160 ? { right: tip.width - tip.x + 12 } : { left: tip.x + 12 }),
      ...(tip.height - tip.y < 90 ? { bottom: tip.height - tip.y + 12 } : { top: tip.y + 12 }),
    }}>
      {rows.map(([label, value]) => <div key={label}>{label}: {value}</div>)}
    </div>
  );
}
