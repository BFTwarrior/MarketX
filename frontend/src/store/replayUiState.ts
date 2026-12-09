"use client";

import { atom } from "jotai";
import type { CreateReplaySessionInput } from "@/services/api/resources/replayApi";
import {
  replayTracksForLayout,
  replayTracksForBackend,
  type ChartLayoutPreset,
  type ChartPaneState,
  type ReplayLayoutMode,
} from "./replayLayoutStore";
import { TF_SECONDS, type Timeframe } from "../types";

export type ReplaySelectionMode = "idle" | "selecting" | "reselecting";
export type ReplaySpeed = 0.1 | 0.2 | 0.3 | 0.5 | 1 | 3 | 5 | 7 | 10;

/**
 * Speed ladder, matching TradingView's Replay menu top-to-bottom
 * (fastest first). `replaySpeedDescription` renders the cadence beside it.
 */
export const REPLAY_SPEEDS: ReplaySpeed[] = [10, 7, 5, 3, 1, 0.5, 0.3, 0.2, 0.1];

/**
 * The interval between revealed bars. `auto` lets the backend derive it from
 * the chart timeframe; the rest are explicit TradingView-style choices.
 * `tick` is not a duration but "advance one base row per step".
 */
export type ReplayIntervalChoice = "auto" | "tick" | "1s" | "1m";

export const REPLAY_INTERVAL_CHOICES: ReplayIntervalChoice[] = ["tick", "1s", "1m"];

/** Wire value accepted by the backend `set_replay_interval` / create commands. */
export function replayIntervalWireValue(choice: ReplayIntervalChoice): string {
  if (choice === "auto") return "auto";
  if (choice === "tick") return "ticks";
  if (choice === "1s") return "1s";
  return "1m";
}

export function replayIntervalLabel(choice: ReplayIntervalChoice): string {
  if (choice === "auto") return "自动";
  if (choice === "tick") return "1 tick";
  if (choice === "1s") return "1 秒";
  return "1 分钟";
}

/** The interval chooser is an override; `auto` follows the chart timeframe. */
export const replayIntervalChoiceAtom = atom<ReplayIntervalChoice>("auto");
const REPLAY_INTERVAL_CANDIDATES = [86400, 14400, 7200, 3600, 1800, 900, 300, 180, 60];
export const replaySelectionModeAtom = atom<ReplaySelectionMode>("idle");
/** Shared UTC candidate used only to paint read-only sibling-chart mirrors. */
export const replaySelectionCandidateTimeAtom = atom<number | null>(null);
/** Active-chart scissors position normalized to the pane height. */
export const replaySelectionPointerRatioAtom = atom(0.5);
/** Desktop Replay transport visibility is separate from chart-point selection. */
export const replayToolbarOpenAtom = atom(false);
/** Monotonic request raised when the Replay workspace should open. */
export const replayWorkspaceRequestAtom = atom(0);

export const beginReplaySelectionAtom = atom(null, (_get, set) => {
  set(replaySelectionCandidateTimeAtom, null);
  set(replaySelectionPointerRatioAtom, 0.5);
  set(replaySelectionModeAtom, "selecting");
});

export const beginReplayReselectionAtom = atom(null, (_get, set) => {
  set(replaySelectionCandidateTimeAtom, null);
  set(replaySelectionPointerRatioAtom, 0.5);
  set(replaySelectionModeAtom, "reselecting");
});

export const cancelReplaySelectionAtom = atom(null, (_get, set) => {
  set(replaySelectionCandidateTimeAtom, null);
  set(replaySelectionPointerRatioAtom, 0.5);
  set(replaySelectionModeAtom, "idle");
});

export const requestReplayWorkspaceAtom = atom(null, (get, set) => {
  set(replayWorkspaceRequestAtom, get(replayWorkspaceRequestAtom) + 1);
});

export function replaySpeedLabel(speed: number): string {
  return `${speed}x`;
}

/**
 * Cadence text beside each speed, worded the way TradingView's localized UI does:
 * `10 updates per second` / `1 update every 2 seconds`. The speed ladder reads as "how often the
 * session advances", which is the number a user actually reasons about.
 */
export function replaySpeedDescription(speed: number): string {
  if (speed < 1) return `每${Math.round(1 / speed)}秒更新1次`;
  return `每1秒更新${speed}次`;
}

export function replayAutoIntervalSeconds(
  tracks: Array<{ chartTimeframe: string; dataset: { baseIntervalSeconds: number } }>,
): number | null {
  return REPLAY_INTERVAL_CANDIDATES.find((candidate) => tracks.every((track) => {
    const chartSeconds = TF_SECONDS[track.chartTimeframe as Timeframe];
    const sourceSeconds = track.dataset.baseIntervalSeconds;
    if (!chartSeconds || candidate < sourceSeconds) return false;
    if (track.chartTimeframe === "1M") return candidate === 86400;
    return chartSeconds % candidate === 0;
  })) ?? null;
}

export function replayControlMessage(input: {
  enabled: boolean;
  authenticated: boolean;
  connection: string;
  error: string | null;
}): string | null {
  if (!input.enabled) return "Replay is disabled by the deployment kill switch.";
  if (!input.authenticated) return "Replay service is unavailable until the guest workspace reconnects.";
  if (input.connection === "connecting") return "Preparing Replay dataset...";
  return input.error;
}

export function replaySessionInputAt(
  timeSeconds: number,
  active: { symbol: string; chartTimeframe: Timeframe },
  mode: ReplayLayoutMode,
  preset: ChartLayoutPreset,
  speed = 1,
  layout?: {
    panes: readonly ChartPaneState[];
    activeSlot: number;
  },
  interval: ReplayIntervalChoice = "auto",
): CreateReplaySessionInput {
  const activeSlot = layout?.activeSlot ?? 0;
  const layoutTracks = replayTracksForLayout(
    mode,
    preset,
    { ...active, slot: activeSlot },
    layout?.panes,
    activeSlot,
  ).map((track) => ({
    ...track,
    required: mode === "single_chart" || track.slot === activeSlot,
  }));

  return {
    mode,
    start: { kind: "time", time: new Date(timeSeconds * 1000).toISOString() },
    replayInterval: replayIntervalWireValue(interval) as CreateReplaySessionInput["replayInterval"],
    speed,
    tracks: replayTracksForBackend(mode, layoutTracks),
    trading: {
      enabled: true,
      startingEquity: "10000",
      baseCurrency: "USD",
      commission: { kind: "per_unit", value: "0" },
      barPathModel: "conservative_ohlc",
    },
  };
}
