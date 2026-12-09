"use client";

import { useEffect, useRef } from "react";
import type { Time } from "lightweight-charts";
import { useAtomValue } from "jotai";
import type { Candle } from "@/types";
import { useChartCtx } from "@/components/chart/ChartContext";
import { projectReplaySelectionX } from "@/components/chart/replaySelectionProjection";
import { formatReplayCursorLabel } from "./ReplaySelectionLayer";
import { appLanguageAtom } from "@/store/localeStore";
import {
  replaySelectionCandidateTimeAtom,
  replaySelectionModeAtom,
  replaySelectionPointerRatioAtom,
} from "@/store/replayUiState";

function utcSeconds(time: Time): number | null {
  if (typeof time === "number") return time;
  if (typeof time === "string") {
    const parsed = Date.parse(time);
    return Number.isFinite(parsed) ? parsed / 1000 : null;
  }
  const day = time as { year?: number; month?: number; day?: number };
  if (!day.year || !day.month || !day.day) return null;
  return Date.UTC(day.year, day.month - 1, day.day) / 1000;
}

function drawScissors(graphics: CanvasRenderingContext2D, x: number, y: number): void {
  graphics.save();
  graphics.lineCap = "round";
  graphics.lineWidth = 2;
  graphics.strokeStyle = "#0F0F0F";
  graphics.beginPath();
  graphics.moveTo(x - 5, y - 7);
  graphics.lineTo(x + 2.8, y + 3.4);
  graphics.moveTo(x + 5, y - 7);
  graphics.lineTo(x - 2.8, y + 3.4);
  graphics.stroke();
  graphics.fillStyle = "#ffffff";
  for (const offset of [-4, 4]) {
    graphics.beginPath();
    graphics.arc(x + offset, y + 5, 2, 0, Math.PI * 2);
    graphics.fill();
    graphics.stroke();
  }
  graphics.restore();
}

/** Passive sibling-pane projection of the active chart's shared UTC candidate. */
export function ReplaySelectionMirrorLayer({ candidates }: { candidates: Candle[] }) {
  const ctx = useChartCtx();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const selection = useAtomValue(replaySelectionModeAtom);
  const candidateTime = useAtomValue(replaySelectionCandidateTimeAtom);
  const pointerRatio = useAtomValue(replaySelectionPointerRatioAtom);
  const language = useAtomValue(appLanguageAtom);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ctx) return;
    const redraw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const widthPx = Math.max(1, Math.round(rect.width * dpr));
      const heightPx = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== widthPx || canvas.height !== heightPx) {
        canvas.width = widthPx;
        canvas.height = heightPx;
      }
      const graphics = canvas.getContext("2d");
      if (!graphics) return;
      graphics.setTransform(dpr, 0, 0, dpr, 0, 0);
      graphics.clearRect(0, 0, rect.width, rect.height);
      if (selection === "idle" || candidateTime == null || rect.width <= 0 || rect.height <= 0) return;

      const timeScale = ctx.chart.timeScale();
      // The overlay canvas includes the price axis, while timeScale.width()
      // ends at the plot boundary. Keep mirrored future shading and labels
      // inside the plot so the axis stays fully visible.
      const plotWidth = Math.min(rect.width, timeScale.width());
      const visible = timeScale.getVisibleRange();
      if (!visible || plotWidth <= 0) return;
      const from = utcSeconds(visible.from);
      const to = utcSeconds(visible.to);
      if (from == null || to == null) return;
      const projectedX = projectReplaySelectionX(
        candidates.map((candle) => candle.time),
        candidates.map((candle) => timeScale.timeToCoordinate(candle.time as Candle["time"] as never)),
        candidateTime,
        { from: Math.min(from, to), to: Math.max(from, to) },
        plotWidth,
      );
      if (projectedX == null) return;

      const accent = "#2962ff";
      graphics.fillStyle = "rgba(255,255,255,0.58)";
      graphics.fillRect(projectedX, 0, Math.max(0, plotWidth - projectedX), rect.height);
      graphics.strokeStyle = accent;
      graphics.lineWidth = 1;
      graphics.beginPath();
      graphics.moveTo(projectedX, 0);
      graphics.lineTo(projectedX, rect.height);
      graphics.stroke();

      const label = formatReplayCursorLabel(candidateTime, language);
      graphics.font = '600 11px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
      const labelWidth = graphics.measureText(label).width + 16;
      const labelCenter = Math.max(
        labelWidth / 2 + 4,
        Math.min(plotWidth - labelWidth / 2 - 4, projectedX),
      );
      const labelY = Math.max(4, rect.height - 25);
      graphics.fillStyle = accent;
      graphics.fillRect(labelCenter - labelWidth / 2, labelY, labelWidth, 21);
      graphics.fillStyle = "#ffffff";
      graphics.textBaseline = "middle";
      graphics.textAlign = "center";
      graphics.fillText(label, labelCenter, labelY + 11.5);
      graphics.textAlign = "start";
      drawScissors(graphics, projectedX, Math.max(0, Math.min(rect.height, rect.height * pointerRatio)));
    };
    ctx.chart.timeScale().subscribeVisibleLogicalRangeChange(redraw);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(redraw);
    observer?.observe(canvas);
    redraw();
    return () => {
      ctx.chart.timeScale().unsubscribeVisibleLogicalRangeChange(redraw);
      observer?.disconnect();
    };
  }, [candidateTime, candidates, ctx, language, pointerRatio, selection]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-chart-ui
      data-replay-selection-mirror
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ zIndex: 30, pointerEvents: "none" }}
    />
  );
}
