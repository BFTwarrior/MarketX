export type ChartSyncEvent =
  | { kind: "crosshair"; time: number | null; price?: number }
  | { kind: "time"; anchor: number }
  | { kind: "dateRange"; from: number; to: number };

export interface ChartSyncParticipant {
  slot: number;
  visible: boolean;
  apply: (event: ChartSyncEvent) => void;
}

export interface TimestampRange {
  from: number;
  to: number;
}

export function isChartSyncEventEnabled(
  options: { crosshair: boolean; time: boolean; dateRange: boolean },
  event: ChartSyncEvent,
): boolean {
  if (event.kind === "crosshair") return options.crosshair;
  if (event.kind === "time") return options.time;
  return options.dateRange;
}

export function normalizeTimestampRange(
  value: { from: unknown; to: unknown } | null | undefined,
): TimestampRange | null {
  if (!value) return null;
  if (typeof value.from !== "number" || typeof value.to !== "number") return null;
  const from = Number(value.from);
  const to = Number(value.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return null;
  return { from, to };
}

/** Keep the target's own visible bar count while centering it on a UTC time. */
export function logicalRangeAroundAnchor(
  anchor: number,
  current: { from: number; to: number } | null | undefined,
): { from: number; to: number } | null {
  if (!Number.isFinite(anchor) || !current) return null;
  const span = current.to - current.from;
  if (!Number.isFinite(span) || span <= 0) return null;
  return { from: anchor - span / 2, to: anchor + span / 2 };
}

export function nearestTimestamp(
  timestamps: readonly number[],
  requested: number,
): number | null {
  if (!Number.isFinite(requested) || timestamps.length === 0) return null;
  let low = 0;
  let high = timestamps.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((timestamps[middle] ?? Number.POSITIVE_INFINITY) < requested) low = middle + 1;
    else high = middle;
  }
  const after = timestamps[low];
  if (!Number.isFinite(after)) return null;
  const before = timestamps[low - 1];
  if (!Number.isFinite(before)) return after;
  return requested - before <= after - requested ? before : after;
}

function eventKey(event: ChartSyncEvent): string {
  return JSON.stringify(event);
}

/**
 * Small synchronous event hub. A peer cannot become a source while it is
 * applying a broadcast, and unchanged echoes are ignored after chart snapping.
 */
export function createChartSyncHub() {
  const participants = new Map<number, Set<ChartSyncParticipant>>();
  const applying = new Set<number>();
  const lastApplied = new Map<number, string>();

  return {
    register(participant: ChartSyncParticipant) {
      const slotParticipants = participants.get(participant.slot) ?? new Set<ChartSyncParticipant>();
      slotParticipants.add(participant);
      participants.set(participant.slot, slotParticipants);
      return () => {
        const current = participants.get(participant.slot);
        current?.delete(participant);
        if (current?.size === 0) {
          participants.delete(participant.slot);
          applying.delete(participant.slot);
          lastApplied.delete(participant.slot);
        }
      };
    },
    publish(sourceSlot: number, event: ChartSyncEvent) {
      const sources = participants.get(sourceSlot);
      if (!sources || ![...sources].some((source) => source.visible) || applying.has(sourceSlot)) return;
      const key = eventKey(event);
      if (lastApplied.get(sourceSlot) === key) return;
      for (const [targetSlot, slotParticipants] of participants) {
        if (targetSlot === sourceSlot || applying.has(targetSlot)) continue;
        const visibleTargets = [...slotParticipants].filter((participant) => participant.visible);
        if (visibleTargets.length === 0) continue;
        applying.add(targetSlot);
        lastApplied.set(targetSlot, key);
        try {
          for (const participant of visibleTargets) participant.apply(event);
        } finally {
          applying.delete(targetSlot);
        }
      }
    },
  };
}

export const chartSyncHub = createChartSyncHub();
export function attachChartSyncRuntime(input: {
  chart: IChartApi;
  series: ISeriesApi<"Candlestick">;
  container: HTMLElement | null;
  getTimestamps: () => readonly number[];
  slot: number;
  visible: boolean;
  interactive: boolean;
  isActiveSource?: () => boolean;
  options: ChartSyncOptions;
}) {
  const { chart, series, container, getTimestamps, slot, visible, interactive, options } = input;
  const isActiveSource = input.isActiveSource ?? (() => interactive);
  const listenForSourceEvents = interactive || input.isActiveSource != null;
  const timeScale = chart.timeScale();
  // Chart libraries can deliver snapped/rounded programmatic changes on a
  // later animation frame. Keep that channel muted until real user input.
  const muted = new Set<ChartSyncEvent["kind"]>();
  const apply = (event: ChartSyncEvent) => {
    if (!visible || !isChartSyncEventEnabled(options, event)) return;
    muted.add(event.kind);
    if (event.kind === "time") muted.add("dateRange");
    if (event.kind === "crosshair") {
      const timestamps = getTimestamps();
      if (
        event.time == null || !Number.isFinite(event.price) || timestamps.length === 0 ||
        event.time < timestamps[0]! || event.time > timestamps[timestamps.length - 1]!
      ) {
        chart.clearCrosshairPosition();
        return;
      }
      const time = nearestTimestamp(timestamps, event.time);
      if (time != null) chart.setCrosshairPosition(event.price!, time as UTCTimestamp, series);
      return;
    }
    if (event.kind === "dateRange") {
      const range = normalizeTimestampRange(event);
      if (!range || getTimestamps().length === 0) return;
      timeScale.setVisibleRange({
        from: range.from as UTCTimestamp,
        to: range.to as UTCTimestamp,
      });
      return;
    }
    const timestamps = getTimestamps();
    const current = timeScale.getVisibleLogicalRange();
    if (!current || timestamps.length === 0) return;
    const matched = nearestTimestamp(timestamps, event.anchor);
    if (matched == null) return;
    const coordinate = timeScale.timeToCoordinate(matched as UTCTimestamp);
    if (coordinate == null) return;
    const targetAnchor = timeScale.coordinateToLogical(coordinate);
    if (targetAnchor == null) return;
    const range = logicalRangeAroundAnchor(Number(targetAnchor), current);
    if (range) timeScale.setVisibleLogicalRange(range);
  };

  const unregister = chartSyncHub.register({ slot, visible, apply });
  let disposed = false;
  const handleCrosshairMove: Parameters<IChartApi["subscribeCrosshairMove"]>[0] = (param) => {
    if (disposed || !isActiveSource() || !options.crosshair || muted.has("crosshair")) return;
    const time = crosshairTimeToTimestamp(param.time);
    const timestamps = getTimestamps();
    if (time == null || !param.point || timestamps.length === 0) {
      chartSyncHub.publish(slot, { kind: "crosshair", time: null });
      return;
    }
    const price = series.coordinateToPrice(param.point.y);
    if (price == null || !Number.isFinite(price)) {
      chartSyncHub.publish(slot, { kind: "crosshair", time: null });
      return;
    }
    chartSyncHub.publish(slot, { kind: "crosshair", time, price });
  };
  const handleVisibleTimeRange: Parameters<typeof timeScale.subscribeVisibleTimeRangeChange>[0] = (range) => {
    if (disposed || !isActiveSource() || muted.has("dateRange")) return;
    const normalized = normalizeTimestampRange(range && {
      from: crosshairTimeToTimestamp(range.from),
      to: crosshairTimeToTimestamp(range.to),
    });
    if (!normalized) return;
    if (options.dateRange) {
      chartSyncHub.publish(slot, { kind: "dateRange", ...normalized });
    }
  };
  const handleChartClick: Parameters<IChartApi["subscribeClick"]>[0] = (param) => {
    if (disposed || !isActiveSource() || !options.time) return;
    const anchor = crosshairTimeToTimestamp(param.time);
    if (anchor != null) chartSyncHub.publish(slot, { kind: "time", anchor });
  };
  const handlePointerLeave = () => {
    if (isActiveSource() && options.crosshair) {
      chartSyncHub.publish(slot, { kind: "crosshair", time: null });
    }
  };
  const claimRangeInput = () => { muted.delete("dateRange"); muted.delete("time"); };
  const claimCrosshairInput = () => { muted.delete("crosshair"); };

  if (listenForSourceEvents) {
    chart.subscribeCrosshairMove(handleCrosshairMove);
    timeScale.subscribeVisibleTimeRangeChange(handleVisibleTimeRange);
    chart.subscribeClick(handleChartClick);
    container?.addEventListener("pointerleave", handlePointerLeave);
    for (const event of ["pointerdown", "wheel", "keydown", "touchstart"]) container?.addEventListener(event, claimRangeInput);
    container?.addEventListener("pointermove", claimCrosshairInput);
  }

  return () => {
    disposed = true;
    unregister();
    if (listenForSourceEvents) {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      timeScale.unsubscribeVisibleTimeRangeChange(handleVisibleTimeRange);
      chart.unsubscribeClick(handleChartClick);
      container?.removeEventListener("pointerleave", handlePointerLeave);
      for (const event of ["pointerdown", "wheel", "keydown", "touchstart"]) container?.removeEventListener(event, claimRangeInput);
      container?.removeEventListener("pointermove", claimCrosshairInput);
    }
    chart.clearCrosshairPosition();
  };
}
import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";
import type { ChartSyncOptions } from "@/store/replayLayoutStore";
import { crosshairTimeToTimestamp } from "./crosshairSynchronization";

