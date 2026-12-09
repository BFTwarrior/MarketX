"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { IChartApi, Time, UTCTimestamp } from "lightweight-charts";
import { Check, X } from "lucide-react";
import { getDefaultStore, useAtomValue, useSetAtom } from "jotai";
import { useChartCtx } from "@/components/chart/ChartContext";
import { setChartInteractionLocked } from "@/components/chart/chartInteractionLock";
import { resistedReplayBarIndex } from "@/components/chart/replayBarResistance";
import { createReplaySelectionFrame } from "@/components/chart/replaySelectionFrame";
import { projectReplaySelectionX } from "@/components/chart/replaySelectionProjection";
import { replaySelectionCursorRoot } from "@/components/chart/replaySelectionCursor";
import { setBackendSessionAtom } from "@/store/authStore";
import { setActiveToolAtom, symbolAtom, timeframeAtom } from "@/store/chartStore";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  replayLayoutModeAtom,
} from "@/store/replayLayoutStore";
import {
  replayClientStore,
  useReplayClientProjection,
} from "@/store/replayClientStore";
import {
  moveActiveReplayTo,
  startReplaySession,
} from "@/services/replay/replaySocket";
import { appLanguageAtom } from "@/store/localeStore";
import { ChartPopupSurface } from "@/components/chart/ChartPopupSurface";
import type { Candle } from "@/types";
import {
  nearestReplayCandidateIndex,
  reconcileReplayPreviewIndex,
} from "@/components/chart/replayViewport";
import {
  beginReplayReselectionAtom,
  beginReplaySelectionAtom,
  cancelReplaySelectionAtom,
  replaySelectionModeAtom,
  replaySelectionCandidateTimeAtom,
  replaySelectionPointerRatioAtom,
  replaySessionInputAt,
} from "./replayUiState";

declare global {
  interface Window {
    __replaySelectionTest?: {
      begin: (mode?: "selecting" | "reselecting") => void;
      cancel: () => void;
      dropSession: () => void;
      setConnection: (connection: "idle" | "connecting") => void;
      snapshot: () => {
        active: boolean;
        candidateCount: number;
        previewIndex: number | null;
        selection: string;
        lineX: number | null;
        scissorsX: number | null;
        scissorsY: number | null;
      };
    };
  }
}

function formatReplayCandidate(timeSec: number, language: string): string {
  const locale = language.toLowerCase().startsWith("zh") ? "zh-CN" : language;
  const options: Intl.DateTimeFormatOptions = {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };
  const date = new Date(timeSec * 1000);
  const formatter = new Intl.DateTimeFormat(locale, options);
  if (!language.toLowerCase().startsWith("zh")) return formatter.format(date);
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.month}月${parts.day}日 ${parts.hour}:${parts.minute}`;
}

function chartTimeToUtcSeconds(time: Time): number | null {
  if (typeof time === "number") return time;
  if (typeof time === "string") {
    const parsed = Date.parse(time);
    return Number.isFinite(parsed) ? parsed / 1000 : null;
  }
  const day = time as { year?: number; month?: number; day?: number };
  if (!day.year || !day.month || !day.day) return null;
  return Date.UTC(day.year, day.month - 1, day.day) / 1000;
}

export function formatReplayCursorLabel(timeSec: number, language: string): string {
  const date = new Date(timeSec * 1000);
  const locale = language.toLowerCase().startsWith("zh") ? "zh-CN" : language;
  const parts = Object.fromEntries(new Intl.DateTimeFormat(locale, {
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  if (language.toLowerCase().startsWith("zh")) {
    return `回放: ${parts.weekday} ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  }
  return `Replay: ${parts.weekday} ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function setChartRootCursor(chart: IChartApi | null, cursor: string): void {
  const root = replaySelectionCursorRoot(chart);
  if (root) root.style.cursor = cursor;
}

/** Touch-, pointer-, and keyboard-capable UTC candidate selection overlay. */
/**
 * Replay scissors metrics, matching TradingView: two ring handles under a pair
 * of crossing blades. Drawn on the same canvas and in the same pass as the
 * Replay line, so the glyph centre is always on the line and a hover never
 * causes a React re-render.
 */
function drawReplayScissors(
  graphics: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
): void {
  graphics.save();
  graphics.lineCap = "round";
  graphics.lineWidth = 2;
  graphics.strokeStyle = "#0F0F0F";
  graphics.beginPath();
  graphics.moveTo(centerX - 5, centerY - 7);
  graphics.lineTo(centerX + 2.8, centerY + 3.4);
  graphics.moveTo(centerX + 5, centerY - 7);
  graphics.lineTo(centerX - 2.8, centerY + 3.4);
  graphics.stroke();
  graphics.fillStyle = "#ffffff";
  for (const offset of [-4, 4]) {
    graphics.beginPath();
    graphics.arc(centerX + offset, centerY + 5, 2, 0, Math.PI * 2);
    graphics.fill();
    graphics.stroke();
  }
  graphics.restore();
}

export function ReplaySelectionLayer({ candidates }: { candidates: Candle[] }) {
  const ctx = useChartCtx();
  const chart = ctx?.chart;
  const selection = useAtomValue(replaySelectionModeAtom);
  const candidateTime = useAtomValue(replaySelectionCandidateTimeAtom);
  const pointerRatio = useAtomValue(replaySelectionPointerRatioAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const language = useAtomValue(appLanguageAtom);
  const layoutPreset = useAtomValue(chartLayoutPresetAtom);
  const replayMode = useAtomValue(replayLayoutModeAtom);
  const panes = useAtomValue(chartPanesAtom);
  const activeSlot = useAtomValue(activeChartSlotAtom);
  const projection = useReplayClientProjection();
  const cancelSelection = useSetAtom(cancelReplaySelectionAtom);
  const setCandidateTime = useSetAtom(replaySelectionCandidateTimeAtom);
  const setPointerRatio = useSetAtom(replaySelectionPointerRatioAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewIndexRef = useRef<number | null>(null);
  const previewTimeRef = useRef<number | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const seededSelectionRef = useRef<"idle" | "selecting" | "reselecting">("idle");
  const dirtyRef = useRef(false);
  const frames = useMemo(() => createReplaySelectionFrame(
    (callback) => requestAnimationFrame(callback),
    (id) => cancelAnimationFrame(id),
  ), []);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const pointerYRef = useRef<number | null>(null);
  /** Geometry of the last painted frame, in viewport coordinates. */
  const frameGeometryRef = useRef<{
    lineX: number;
    scissorsX: number;
    pointerY: number;
  } | null>(null);
  const active = selection !== "idle";
  const candidateSeries = useMemo(() => candidates, [candidates]);
  const candidateTimes = useMemo(
    () => candidateSeries.map((candle) => candle.time),
    [candidateSeries],
  );

  const nearestIndex = useCallback((clientX: number): number | null => {
    const canvas = canvasRef.current;
    if (!ctx || !canvas || candidateSeries.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const time = ctx.chart.timeScale().coordinateToTime(x);
    if (time == null) {
      // Coordinate-to-time is null in pre/post-data whitespace and briefly
      // while the chart is settling. Resolve against projected candidates so
      // the initial selection line still lands inside the visible viewport.
      let bestIndex: number | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < candidateSeries.length; index++) {
        const projected = ctx.chart.timeScale().timeToCoordinate(
          candidateSeries[index].time as UTCTimestamp,
        );
        if (projected == null) continue;
        const distance = Math.abs(projected - x);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      }
      return bestIndex ?? (x < rect.width / 2 ? 0 : candidateSeries.length - 1);
    }
    const index = nearestReplayCandidateIndex(
      candidateTimes,
      time as number,
    );
    return index >= 0 ? index : null;
  }, [candidateSeries, candidateTimes, ctx]);

  /**
   * Pointer-driven bar selection with a little resistance. The line holds the
   * bar it is already on until the pointer clears that bar's midpoint by the
   * configured margin; only then does it snap to the nearest bar.
   */
  const resistedIndex = useCallback((clientX: number): number | null => {
    const target = nearestIndex(clientX);
    const current = previewIndexRef.current;
    if (target == null || current == null || target === current) return target;
    const canvas = canvasRef.current;
    const currentTime = candidateSeries[current]?.time;
    if (!ctx || !canvas || currentTime == null) return target;
    const rect = canvas.getBoundingClientRect();
    const pointerX = clientX - rect.left;
    const currentX = ctx.chart.timeScale().timeToCoordinate(
      currentTime as UTCTimestamp,
    );
    if (currentX == null) return target;
    const step = pointerX >= currentX ? 1 : -1;
    const neighbourTime = candidateSeries[current + step]?.time;
    const neighbourX = neighbourTime == null
      ? null
      : ctx.chart.timeScale().timeToCoordinate(neighbourTime as UTCTimestamp);
    return resistedReplayBarIndex({
      pointerX,
      currentX,
      neighbourX,
      targetIndex: target,
      currentIndex: current,
    });
  }, [candidateSeries, ctx, nearestIndex]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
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
    dirtyRef.current = false;

    const index = previewIndexRef.current;
    const candle = index == null ? undefined : candidateSeries[index];
    if (!active || !candle) {
      frameGeometryRef.current = null;
      return;
    }
    const timeScale = ctx.chart.timeScale();
    const plotWidth = Math.min(rect.width, timeScale.width());
    const visibleRange = timeScale.getVisibleRange();
    const visibleFrom = visibleRange ? chartTimeToUtcSeconds(visibleRange.from) : null;
    const visibleTo = visibleRange ? chartTimeToUtcSeconds(visibleRange.to) : null;
    const selectedTime = previewTimeRef.current ?? candle.time;
    const projectedX = projectReplaySelectionX(
      candidateTimes,
      candidateSeries.map((item) => timeScale.timeToCoordinate(item.time as UTCTimestamp)),
      selectedTime,
      visibleFrom == null || visibleTo == null
        ? null
        : { from: Math.min(visibleFrom, visibleTo), to: Math.max(visibleFrom, visibleTo) },
      plotWidth,
    );
    if (projectedX == null || plotWidth <= 0) return;

    const accent = "#2962ff";
    const x = Math.max(0, Math.min(plotWidth, projectedX));

    graphics.fillStyle = "rgba(255,255,255,0.58)";
    graphics.fillRect(x, 0, Math.max(0, plotWidth - x), rect.height);
    graphics.strokeStyle = accent;
    graphics.lineWidth = 1;
    graphics.setLineDash([]);
    graphics.beginPath();
    graphics.moveTo(x, 0);
    graphics.lineTo(x, rect.height);
    graphics.stroke();
    graphics.setLineDash([]);

    const label = formatReplayCursorLabel(selectedTime, language);
    graphics.font = '600 11px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
    const labelWidth = graphics.measureText(label).width + 16;
    const labelCenter = Math.max(
      labelWidth / 2 + 4,
      Math.min(plotWidth - labelWidth / 2 - 4, x),
    );
    const labelY = Math.max(4, rect.height - 25);
    graphics.fillStyle = accent;
    graphics.fillRect(labelCenter - labelWidth / 2, labelY, labelWidth, 21);
    graphics.fillStyle = "#ffffff";
    graphics.textBaseline = "middle";
    graphics.textAlign = "center";
    graphics.fillText(label, labelCenter, labelY + 11.5);
    graphics.textAlign = "start";

    const pointerY = Math.max(
      0,
      Math.min(rect.height, pointerYRef.current ?? rect.height / 2),
    );
    drawReplayScissors(graphics, x, pointerY);
    frameGeometryRef.current = {
      lineX: x + rect.left,
      scissorsX: x + rect.left,
      pointerY: pointerY + rect.top,
    };
  }, [active, candidateSeries, candidateTimes, ctx, language]);

  // Pending RAFs must read the latest committed renderer. A closure captured
  // while inactive could otherwise clear the canvas after selection starts.
  useLayoutEffect(() => {
    frames.setRenderer(() => { if (dirtyRef.current) draw(); });
    dirtyRef.current = true;
    frames.schedule();
  }, [draw, frames]);
  const scheduleDraw = useCallback(() => frames.schedule(), [frames]);

  const updatePreview = useCallback((index: number | null) => {
    if (index === previewIndexRef.current) return;
    previewIndexRef.current = index;
    setPreviewIndex(index);
    dirtyRef.current = true;
    scheduleDraw();
  }, [scheduleDraw]);

  const selectPreviewIndex = useCallback((index: number | null) => {
    const candidate = index == null ? undefined : candidateSeries[index];
    const safeIndex = candidate ? index : null;
    previewTimeRef.current = candidate?.time ?? null;
    setCandidateTime(candidate?.time ?? null);
    updatePreview(safeIndex);
  }, [candidateSeries, setCandidateTime, updatePreview]);

  const commitSelection = useCallback((index: number | null) => {
    const candle = index == null ? undefined : candidateSeries[index];
    const selectedTime = candle ? previewTimeRef.current ?? candle.time : null;
    if (!active || !candle || selectedTime == null) return;
    const request = projection.snapshot
      ? moveActiveReplayTo(new Date(selectedTime * 1000).toISOString())
      : startReplaySession(replaySessionInputAt(
          selectedTime,
          { symbol, chartTimeframe: timeframe },
          replayMode,
          layoutPreset,
          1,
          { panes, activeSlot },
        ));
    void request.then(() => cancelSelection()).catch(() => {
      // Keep the selector open so the user can retry another bar. The Replay
      // projection exposes the actionable API error in the transport bar.
    });
  }, [
    active,
    activeSlot,
    cancelSelection,
    candidateSeries,
    layoutPreset,
    panes,
    projection.snapshot,
    replayMode,
    symbol,
    timeframe,
  ]);

  useLayoutEffect(() => {
    if (active) {
      // Replay selection owns the pointer presentation. Keep the chart in its
      // normal cursor mode so the native crosshair does not appear beneath the
      // scissors marker.
      setActiveTool("cursor");
      setChartRootCursor(ctx?.chart ?? null, "none");
    }
  }, [active, ctx, setActiveTool]);

  useLayoutEffect(() => {
    if (!active) return;
    if (candidateSeries.length === 0) {
      previewTimeRef.current = null;
      seededSelectionRef.current = "idle";
      updatePreview(null);
      return;
    }
    const currentIndex = previewIndexRef.current;
    const previousTime = previewTimeRef.current;
    if (currentIndex == null || previousTime == null) return;
    const nextIndex = reconcileReplayPreviewIndex(
      candidateTimes,
      previousTime,
      currentIndex,
    );
    if (
      nextIndex !== currentIndex ||
      candidateSeries[currentIndex]?.time !== previousTime
    ) {
      selectPreviewIndex(nextIndex);
    }
  }, [
    active,
    candidateSeries,
    candidateTimes,
    selectPreviewIndex,
    updatePreview,
  ]);

  useEffect(() => {
    if (!chart) return;
    setChartInteractionLocked(chart, "replay-selection", active);
    if (active) {
      setChartRootCursor(chart, "none");
      // Replay selection owns the vertical guide. Hide the chart's native
      // crosshair so it cannot drift independently from the replay line.
      chart.applyOptions({
        crosshair: {
          vertLine: { visible: false },
          horzLine: { visible: false },
        },
      });
    }
    if (!active) {
      activePointerRef.current = null;
      previewTimeRef.current = null;
      pointerYRef.current = null;
      frameGeometryRef.current = null;
      updatePreview(null);
      setChartRootCursor(chart, "default");
    }
    return () => {
      setChartInteractionLocked(chart, "replay-selection", false);
      chart.applyOptions({
        crosshair: {
          vertLine: { visible: true },
          horzLine: { visible: true },
        },
      });
      setChartRootCursor(chart, "default");
    };
  }, [active, chart, updatePreview]);

  // Before the first hover there is no pointer position to seed from. Seed the
  // selector from the chart centre so the vertical Replay line is visible immediately.
  useEffect(() => {
    if (!active) {
      seededSelectionRef.current = "idle";
      return;
    }
    if (
      !ctx ||
      candidateSeries.length === 0 ||
      seededSelectionRef.current === selection
    ) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    pointerYRef.current = rect.height * pointerRatio;
    if (candidateTime != null) {
      const sharedIndex = nearestReplayCandidateIndex(candidateTimes, candidateTime);
      previewTimeRef.current = candidateTime;
      updatePreview(sharedIndex >= 0 ? sharedIndex : null);
    } else {
      selectPreviewIndex(
        resistedIndex(rect.left + rect.width / 2) ?? candidateSeries.length - 1,
      );
    }
    seededSelectionRef.current = selection;
  }, [active, candidateSeries.length, candidateTime, candidateTimes, ctx, pointerRatio, resistedIndex, selection, selectPreviewIndex, updatePreview]);

  useEffect(() => {
    if (!ctx) return;
    const redraw = () => {
      dirtyRef.current = true;
      scheduleDraw();
    };
    ctx.chart.timeScale().subscribeVisibleLogicalRangeChange(redraw);
    const canvas = canvasRef.current;
    const observer = canvas && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(redraw)
      : null;
    if (canvas) observer?.observe(canvas);
    redraw();
    return () => {
      ctx.chart.timeScale().unsubscribeVisibleLogicalRangeChange(redraw);
      observer?.disconnect();
    };
  }, [ctx, scheduleDraw]);

  useEffect(() => {
    dirtyRef.current = true;
    scheduleDraw();
  }, [active, candidateSeries, ctx?.version, scheduleDraw]);

  useEffect(() => () => frames.cancel(), [frames]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    window.__replaySelectionTest = {
      begin: (mode = "selecting") => {
        const store = getDefaultStore();
        store.set(setBackendSessionAtom, true);
        store.set(
          mode === "reselecting"
            ? beginReplayReselectionAtom
            : beginReplaySelectionAtom,
        );
      },
      cancel: () => {
        const store = getDefaultStore();
        store.set(cancelReplaySelectionAtom);
        store.set(setBackendSessionAtom, false);
      },
      dropSession: () => {
        getDefaultStore().set(setBackendSessionAtom, false);
      },
      setConnection: (connection) => {
        getDefaultStore().set(setBackendSessionAtom, connection === "connecting");
        replayClientStore.setConnection(connection);
      },
      snapshot: () => ({
        active,
        candidateCount: candidateSeries.length,
        previewIndex: previewIndexRef.current,
        selection,
        lineX: frameGeometryRef.current?.lineX ?? null,
        scissorsX: frameGeometryRef.current?.scissorsX ?? null,
        scissorsY: frameGeometryRef.current?.pointerY ?? null,
      }),
    };
    return () => {
      delete window.__replaySelectionTest;
    };
  }, [active, candidateSeries.length, selection]);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    if (
      event.pointerType !== "mouse" &&
      activePointerRef.current !== event.pointerId
    ) return;
    if (activePointerRef.current !== null) event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    pointerYRef.current = Math.max(
      0,
      Math.min(rect.height, event.clientY - rect.top),
    );
    setPointerRatio(rect.height > 0 ? pointerYRef.current / rect.height : 0.5);
    dirtyRef.current = true;
    scheduleDraw();
    // The line follows the pointer sideways and the scissors travels with it:
    // both are painted from the same x in draw(), so the only relative motion
    // between them is vertical.
    selectPreviewIndex(resistedIndex(event.clientX));
  }, [active, resistedIndex, scheduleDraw, selectPreviewIndex, setPointerRatio]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      !active ||
      event.button > 0 ||
      !event.isPrimary ||
      activePointerRef.current !== null
    ) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    pointerYRef.current = Math.max(
      0,
      Math.min(rect.height, event.clientY - rect.top),
    );
    setPointerRatio(rect.height > 0 ? pointerYRef.current / rect.height : 0.5);
    dirtyRef.current = true;
    scheduleDraw();
    activePointerRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The document fallback below still owns pointerup/pointercancel.
    }
    selectPreviewIndex(resistedIndex(event.clientX));
  }, [active, resistedIndex, scheduleDraw, selectPreviewIndex, setPointerRatio]);

  const finishPointerAt = useCallback((pointerId: number, clientX: number) => {
    if (!active || activePointerRef.current !== pointerId) return;
    const index = resistedIndex(clientX);
    selectPreviewIndex(index);
    activePointerRef.current = null;
    const canvas = canvasRef.current;
    try {
      canvas?.releasePointerCapture(pointerId);
    } catch {
      // The browser may already have released capture.
    }
    commitSelection(index);
  }, [active, commitSelection, resistedIndex, selectPreviewIndex]);

  const cancelPointer = useCallback((pointerId: number) => {
    if (activePointerRef.current !== pointerId) return;
    activePointerRef.current = null;
  }, []);

  useEffect(() => {
    if (!active) {
      setChartRootCursor(ctx?.chart ?? null, "default");
      return;
    }
    const handleUp = (event: PointerEvent) => {
      if (activePointerRef.current !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      finishPointerAt(event.pointerId, event.clientX);
    };
    const handleCancel = (event: PointerEvent) => cancelPointer(event.pointerId);
    document.addEventListener("pointerup", handleUp, true);
    document.addEventListener("pointercancel", handleCancel, true);
    return () => {
      document.removeEventListener("pointerup", handleUp, true);
      document.removeEventListener("pointercancel", handleCancel, true);
    };
  }, [active, cancelPointer, ctx, finishPointerAt]);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!active || candidateSeries.length === 0) return;
    const current = previewIndexRef.current ?? candidateSeries.length - 1;
    let next = current;
    if (event.key === "ArrowLeft") next = Math.max(0, current - 1);
    else if (event.key === "ArrowRight") next = Math.min(candidateSeries.length - 1, current + 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = candidateSeries.length - 1;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commitSelection(current);
      return;
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelSelection();
      return;
    } else {
      return;
    }
    event.preventDefault();
    selectPreviewIndex(next);
  }, [active, cancelSelection, candidateSeries.length, commitSelection, selectPreviewIndex]);

  const previewCandle = previewIndex == null ? undefined : candidateSeries[previewIndex];
  const previewLabel = previewCandle ? formatReplayCandidate(previewCandle.time, language) : "No bar available";
  return (
    <>
      <canvas
        ref={canvasRef}
        data-chart-ui
        data-replay-selection-canvas
        role="slider"
        aria-label="Replay start bar"
        aria-hidden={!active}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, candidateSeries.length - 1)}
        aria-valuenow={previewCandle ? previewIndex ?? 0 : 0}
        aria-valuetext={previewLabel}
        tabIndex={active ? 0 : -1}
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={(event) => finishPointerAt(event.pointerId, event.clientX)}
        onPointerCancel={(event) => cancelPointer(event.pointerId)}
        onLostPointerCapture={(event) => cancelPointer(event.pointerId)}
        onPointerLeave={(event) => {
          // Keep the seeded/last preview on pointer-leave and keyboard flows, so a
          // user retains the last deliberate candidate instead of losing the line.
          // Keep the chart cursor hidden while replay selection is active.
        }}
        onContextMenu={(event) => {
          if (!active) return;
          event.preventDefault();
          cancelSelection();
        }}
        className="absolute inset-0 h-full w-full outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
        style={{
          zIndex: 30,
          pointerEvents: active ? "auto" : "none",
          cursor: active ? "none" : "default",
          touchAction: active ? "none" : "auto",
        }}
      />

    </>
  );
}

