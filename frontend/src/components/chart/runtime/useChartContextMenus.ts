"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useAtom } from "jotai";
import type { Candle } from "@/types";
import type { ChartSettings } from "@/store/chartSettingsModel";
import type { ChartAxisMenuState } from "../ChartAxisContextMenu";
import type { ContextMenuState } from "../ChartContextMenu";
import { STATUS_MENU_EVENT } from "../chartStatus";
import { hitChartCandle } from "../chartContextMenuModel";
import { chartPriceScaleRawWidth } from "../chartPriceScaleSide";
import { readPriceScaleWidth } from "../priceChartModel";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import { candleVisibilityAtom } from "@/store/replayLayoutStore";

interface UseChartContextMenusOptions {
  rt: ChartRuntimeRefs;
  ready: boolean;
  candles: Candle[];
  chartSettings: ChartSettings;
  slot: number;
}

/**
 * Manages the chart plot and axis context menus, candle-hit detection,
 * series visibility toggle, and data-table modal state.
 */
export function useChartContextMenus(options: UseChartContextMenusOptions) {
  const { rt, ready, candles, chartSettings, slot } = options;

  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [candleVisibility, setCandleVisibility] = useAtom(candleVisibilityAtom);
  const seriesHidden = candleVisibility[slot] === false;
  const [axisMenu, setAxisMenu] = useState<ChartAxisMenuState | null>(null);
  useStatusMenu(rt, candles, menu, setMenu, setAxisMenu);

  useEffect(() => {
    rt.candleSeries.current?.applyOptions({ visible: !seriesHidden });
  }, [rt.candleSeries, ready, seriesHidden]);

  const setSeriesHidden = (hidden: boolean) => {
    setCandleVisibility((current) => ({ ...current, [slot]: !hidden }));
  };

  const onContextMenu = (e: MouseEvent) => {
    const chart = rt.chart.current;
    const series = rt.candleSeries.current;
    const container = rt.container.current;
    if (!chart || !series || !container) return;
    e.preventDefault();

    const rect = container.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const activePriceScale = chartSettings.scales.axisPosition === "left" ? "left" : "right";
    const activeScaleWidth = readPriceScaleWidth(chart, activePriceScale);
    const priceAxisWidth = Math.max(activeScaleWidth, 56);
    const timeAxisHeight = Math.max(chart.timeScale().height(), 24);
    const onPriceAxis = activePriceScale === "left"
      ? localX <= priceAxisWidth
      : rect.width - localX <= priceAxisWidth;
    const onTimeAxis = rect.height - localY <= timeAxisHeight;

    if (onPriceAxis || onTimeAxis) {
      setMenu(null);
      setAxisMenu({
        axis: onPriceAxis ? "price" : "time",
        x: e.clientX,
        y: e.clientY,
        priceScale: activePriceScale,
      });
      return;
    }
    setAxisMenu(null);

    const price = series.coordinateToPrice(localY);
    const timeScale = chart.timeScale();
    const plotX = localX - chartPriceScaleRawWidth(chart, "left");
    const t = timeScale.coordinateToTime(plotX);
    const candle = t == null ? undefined : candles.find((row) => row.time === Number(t));
    const candleX = t == null ? null : timeScale.timeToCoordinate(t);
    const highY = candle ? series.priceToCoordinate(candle.high) : null;
    const lowY = candle ? series.priceToCoordinate(candle.low) : null;
    const seriesHit = series.options().visible && candleX != null && highY != null && lowY != null &&
      hitChartCandle({ x: plotX, y: localY }, { x: candleX, highY, lowY, barSpacing: timeScale.options().barSpacing });
    const fallbackPrice = candles[candles.length - 1]?.close ?? 0;
    const fallbackTime = candles[candles.length - 1]?.time ?? Math.floor(Date.now() / 1000);

    setMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      price: price == null ? fallbackPrice : (price as number),
      time: t == null ? fallbackTime : (t as number),
      lockTime: candle?.time,
      target: seriesHit ? "series" : "plot",
    });
  };

  return {
    menu,
    setMenu,
    tableOpen,
    setTableOpen,
    seriesHidden,
    setSeriesHidden,
    axisMenu,
    setAxisMenu,
    onContextMenu,
  };
}

// The HUD and plot are siblings. Keep menu events local to their shared pane.
function useStatusMenu(
  rt: ChartRuntimeRefs, candles: Candle[], menu: ContextMenuState | null,
  setMenu: (menu: ContextMenuState) => void, setAxis: (axis: null) => void,
) {
  const onOpenChange = useRef<((open: boolean) => void) | null>(null);
  useEffect(() => {
    if (menu?.target === "series") return;
    onOpenChange.current?.(false);
    onOpenChange.current = null;
  }, [menu]);
  useEffect(() => {
    const pane = rt.container.current?.closest(".chart-workspace");
    const open = (event: Event) => {
      const last = candles.at(-1);
      if (!last || !(event instanceof CustomEvent)) return;
      const { anchor, setMenuOpen } = event.detail;
      onOpenChange.current = setMenuOpen;
      setMenuOpen(true);
      setAxis(null);
      setMenu({ visible: true, target: "series", x: anchor.left, y: anchor.bottom,
        price: last.close, time: last.time });
    };
    pane?.addEventListener(STATUS_MENU_EVENT, open);
    return () => pane?.removeEventListener(STATUS_MENU_EVENT, open);
  }, [rt.container, candles, setAxis, setMenu]);
}
