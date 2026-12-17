"use client";
import { useEffect, useRef } from "react";
import {
  createSeriesMarkers,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import { useChartCtx } from "@/components/chart/ChartContext";
import { positionsAtom } from "@/store/tradeStore";
import { executionModeAtom, mt5PendingOrdersAtom, mt5PositionsAtom } from "@/store/mt5Store";
import { useAtomValue } from "jotai";
import { symbolAtom } from "@/store/chartStore";
import { useReplayTrading } from "@/store/replayTradingClientStore";
import type { Position } from "@/types";
import type { Mt5PendingOrder, Mt5Position } from "@/types/mt5";

/**
 * Draws entry / stop / target price lines on the candle series for live
 * positions in the current symbol. Pure chart side-effect; renders nothing.
 */
export function TradeLevels() {
  const ctx = useChartCtx();
  const positions = useAtomValue(positionsAtom);
  const mt5Positions = useAtomValue(mt5PositionsAtom);
  const mt5PendingOrders = useAtomValue(mt5PendingOrdersAtom);
  const executionMode = useAtomValue(executionModeAtom);
  const symbol = useAtomValue(symbolAtom);
  const replayTrading = useReplayTrading();
  const linesRef = useRef<IPriceLine[]>([]);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const candleSeries = ctx?.candleSeries;

  useEffect(() => {
    if (!candleSeries) return;
    const markers = createSeriesMarkers(candleSeries, []);
    markersRef.current = markers;
    return () => {
      markers.detach();
      if (markersRef.current === markers) markersRef.current = null;
    };
  }, [candleSeries]);

  useEffect(() => {
    if (!candleSeries) return;
    const series = candleSeries;
    const seriesMarkers = markersRef.current;
    if (!seriesMarkers) return;

    clearPriceLines(series, linesRef);
    seriesMarkers.setMarkers([]);

    if (executionMode === "mt5") {
      drawMt5Levels(series, linesRef, mt5Positions, mt5PendingOrders, symbol);
      return () => clearPriceLines(series, linesRef);
    }

    if (replayTrading.active) {
      drawReplayLevels(series, seriesMarkers, linesRef, replayTrading, symbol);
      return () => {
        clearPriceLines(series, linesRef);
        seriesMarkers.setMarkers([]);
      };
    }

    drawSimulatorLevels(series, linesRef, positions, symbol);
    return () => clearPriceLines(series, linesRef);
  }, [
    candleSeries,
    executionMode,
    mt5PendingOrders,
    mt5Positions,
    positions,
    replayTrading.active,
    replayTrading.fills,
    replayTrading.orders,
    replayTrading.positions,
    symbol,
  ]);

  return null;
}

type PriceLineSeries = ISeriesApi<"Candlestick">;
type PriceLineRef = { current: IPriceLine[] };

function clearPriceLines(series: PriceLineSeries, lines: PriceLineRef) {
  lines.current.forEach((line) => series.removePriceLine(line));
  lines.current = [];
}

function addPriceLine(
  series: PriceLineSeries,
  lines: PriceLineRef,
  price: number,
  color: string,
  lineStyle: 0 | 2,
  title: string,
) {
  lines.current.push(
    series.createPriceLine({
      price,
      color,
      lineWidth: 1,
      lineStyle,
      axisLabelVisible: true,
      title,
    }),
  );
}

function drawMt5Levels(
  series: PriceLineSeries,
  lines: PriceLineRef,
  positions: Mt5Position[],
  pendingOrders: Mt5PendingOrder[],
  symbol: string,
) {
  const liveMt5 = positions.filter((position) => position.symbol === symbol);
  for (const position of liveMt5) {
    const tag = position.side === "long" ? "L" : "S";
    addPriceLine(
      series,
      lines,
      position.openPrice,
      "#2962ff",
      0,
      "LIVE #" + position.ticket + " " + tag + " entry",
    );
    if (position.sl) {
      addPriceLine(series, lines, position.sl, "#ef5350", 2, "LIVE #" + position.ticket + " SL");
    }
    if (position.tp) {
      addPriceLine(series, lines, position.tp, "#26a69a", 2, "LIVE #" + position.ticket + " TP");
    }
  }

  for (const order of pendingOrders.filter((candidate) => candidate.symbol === symbol)) {
    const tag = order.side === "buy" ? "L" : "S";
    addPriceLine(
      series,
      lines,
      order.price,
      "#868993",
      2,
      "PENDING #" + order.ticket + " " + tag + " entry",
    );
    if (order.sl) addPriceLine(series, lines, order.sl, "#ef5350", 2, "PENDING #" + order.ticket + " SL");
    if (order.tp) addPriceLine(series, lines, order.tp, "#26a69a", 2, "PENDING #" + order.ticket + " TP");
  }
}

function drawReplayLevels(
  series: PriceLineSeries,
  seriesMarkers: ISeriesMarkersPluginApi<Time>,
  lines: PriceLineRef,
  replayTrading: ReturnType<typeof useReplayTrading>,
  symbol: string,
) {
  const orders = new Map(replayTrading.orders.map((order) => [order.id, order]));
  const fillMarkers: SeriesMarker<Time>[] = replayTrading.fills.map((fill) => {
    const order = orders.get(fill.orderId);
    const buy = order?.side === "buy";
    return {
      time: Math.floor(Date.parse(fill.simulatedAt) / 1000) as Time,
      position: buy ? "belowBar" : "aboveBar",
      color: buy ? "#089981" : "#f23645",
      shape: buy ? "arrowUp" : "arrowDown",
      text: (buy ? "B " : "S ") + fill.quantity.toFixed(2) + " @ " + fill.price,
    };
  });
  seriesMarkers.setMarkers(fillMarkers);

  for (const position of replayTrading.positions.filter(
    (item) => item.symbol === symbol && Math.abs(item.netQuantity) > 1e-12,
  )) {
    const tag = position.netQuantity > 0 ? "L" : "S";
    addPriceLine(series, lines, position.averagePrice, "#2962ff", 0, "Replay " + tag + " entry");
    if (position.stopLoss) {
      addPriceLine(series, lines, position.stopLoss, "#ef5350", 2, "Replay SL");
    }
    if (position.takeProfit) {
      addPriceLine(series, lines, position.takeProfit, "#26a69a", 2, "Replay TP");
    }
  }
}

function drawSimulatorLevels(
  series: PriceLineSeries,
  lines: PriceLineRef,
  positions: Position[],
  symbol: string,
) {
  const live = positions.filter(
    (position) =>
      (position.status === "open" || position.status === "pending") && position.symbol === symbol,
  );

  for (const position of live) {
    const tag = position.side === "long" ? "L" : "S";
    const pending = position.status === "pending";
    addPriceLine(
      series,
      lines,
      position.entry,
      pending ? "#868993" : "#2962ff",
      pending ? 2 : 0,
      tag + " entry",
    );
    if (position.stopLoss) {
      addPriceLine(series, lines, position.stopLoss, "#ef5350", 2, "SL");
    }
    if (position.takeProfit) {
      addPriceLine(series, lines, position.takeProfit, "#26a69a", 2, "TP");
    }
  }
}
