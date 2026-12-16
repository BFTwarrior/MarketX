import type { ChannelLevelConfig, DrawingTool, FibLevelConfig } from "./drawing";

export const DEFAULT_FIB_LEVELS: readonly FibLevelConfig[] = [
  { value: 0, enabled: true, color: "#787b86" },
  { value: 0.236, enabled: true, color: "#f23645" },
  { value: 0.382, enabled: true, color: "#ff9800" },
  { value: 0.5, enabled: true, color: "#4caf50" },
  { value: 0.618, enabled: true, color: "#089981" },
  { value: 0.786, enabled: true, color: "#00bcd4" },
  { value: 1, enabled: true, color: "#787b86" },
  { value: 1.618, enabled: true, color: "#2962ff" },
  { value: 2.618, enabled: true, color: "#f23645" },
  { value: 3.618, enabled: true, color: "#9c27b0" },
  { value: 4.236, enabled: true, color: "#e91e63" },
  { value: 1.272, enabled: false, color: "#9d6b16" },
  { value: 1.414, enabled: false, color: "#a33a43" },
  { value: 2.272, enabled: false, color: "#a66a16" },
  { value: 2.414, enabled: false, color: "#3d7b45" },
  { value: 2, enabled: false, color: "#176d62" },
  { value: 3, enabled: false, color: "#278a96" },
  { value: 3.272, enabled: false, color: "#666666" },
  { value: 3.414, enabled: false, color: "#2f55a4" },
  { value: 4, enabled: false, color: "#a33a43" },
  { value: 4.272, enabled: false, color: "#6f2f84" },
  { value: 4.414, enabled: false, color: "#9b2a56" },
  { value: 4.618, enabled: false, color: "#a66a16" },
  { value: 4.764, enabled: false, color: "#176d62" },
] as const;

/** Enabled default ratios for legacy code paths. */
export const FIB_LEVELS = DEFAULT_FIB_LEVELS.filter((level) => level.enabled).map(
  (level) => level.value,
);

/** TradingView-style trend-based Fibonacci extension ratios. */
export const FIB_EXT_LEVELS = [
  0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.414, 1.618, 2, 2.618, 3.618,
  4.236,
] as const;

export const PITCHFAN_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0.25, enabled: false, color: "#ffb74d" },
  { value: 0.382, enabled: false, color: "#81c784" },
  { value: 0.5, enabled: true, color: "#089981" },
  { value: 0.618, enabled: false, color: "#089981" },
  { value: 0.75, enabled: false, color: "#00bcd4" },
  { value: 1, enabled: true, color: "#2962ff" },
  { value: 1.5, enabled: false, color: "#9c27b0" },
  { value: 1.75, enabled: false, color: "#e91e63" },
  { value: 2, enabled: false, color: "#f77c80" },
] as const;

export const FIB_WEDGE_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0.236, enabled: true, color: "#f23645" },
  { value: 0.382, enabled: true, color: "#ff9800" },
  { value: 0.5, enabled: true, color: "#4caf50" },
  { value: 0.618, enabled: true, color: "#089981" },
  { value: 0.786, enabled: true, color: "#00bcd4" },
  { value: 1, enabled: true, color: "#787b86" },
  { value: 1.618, enabled: false, color: "#2962ff" },
  { value: 2.618, enabled: false, color: "#f23645" },
  { value: 3.618, enabled: false, color: "#673ab7" },
  { value: 4.236, enabled: false, color: "#e91e63" },
  { value: 4.618, enabled: false, color: "#e91e63" },
] as const;

export const FIB_TIME_ZONE_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0, enabled: true, color: "#787b86" },
  { value: 1, enabled: true, color: "#787b86" },
  { value: 2, enabled: true, color: "#f23645" },
  { value: 3, enabled: true, color: "#ff9800" },
  { value: 5, enabled: true, color: "#4caf50" },
  { value: 8, enabled: true, color: "#089981" },
  { value: 13, enabled: true, color: "#00bcd4" },
  { value: 21, enabled: true, color: "#2962ff" },
  { value: 34, enabled: true, color: "#9c27b0" },
  { value: 55, enabled: true, color: "#e91e63" },
  { value: 89, enabled: true, color: "#f77c80" },
] as const;

export const FIB_SPEED_FAN_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0, enabled: true, color: "#787b86" },
  { value: 0.25, enabled: true, color: "#ff9800" },
  { value: 0.382, enabled: true, color: "#00bcd4" },
  { value: 0.5, enabled: true, color: "#4caf50" },
  { value: 0.618, enabled: true, color: "#089981" },
  { value: 0.75, enabled: true, color: "#2962ff" },
  { value: 1, enabled: true, color: "#787b86" },
] as const;

export const TREND_FIB_TIME_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0, enabled: true, color: "#787b86" },
  { value: 0.382, enabled: true, color: "#f23645" },
  { value: 0.5, enabled: false, color: "#81c784" },
  { value: 0.618, enabled: true, color: "#4caf50" },
  { value: 1, enabled: true, color: "#089981" },
  { value: 1.382, enabled: true, color: "#00bcd4" },
  { value: 1.618, enabled: true, color: "#787b86" },
  { value: 2, enabled: true, color: "#2962ff" },
  { value: 2.382, enabled: true, color: "#e91e63" },
  { value: 2.618, enabled: true, color: "#9c27b0" },
  { value: 3, enabled: true, color: "#673ab7" },
] as const;

export const FIB_RADIAL_DEFAULT_LEVELS: readonly FibLevelConfig[] = [
  { value: 0.236, enabled: true, color: "#f23645" },
  { value: 0.382, enabled: true, color: "#ff9800" },
  { value: 0.5, enabled: true, color: "#4caf50" },
  { value: 0.618, enabled: true, color: "#089981" },
  { value: 0.786, enabled: true, color: "#00bcd4" },
  { value: 1, enabled: true, color: "#787b86" },
  { value: 1.618, enabled: true, color: "#2962ff" },
  { value: 2.618, enabled: true, color: "#f23645" },
  { value: 3.618, enabled: true, color: "#9c27b0" },
  { value: 4.236, enabled: true, color: "#e91e63" },
  { value: 4.618, enabled: true, color: "#673ab7" },
] as const;

export function defaultFibLevelsForTool(
  tool: DrawingTool,
  fallbackColor = "#2962ff",
): FibLevelConfig[] {
  if (tool === "pitchfan") return PITCHFAN_DEFAULT_LEVELS.map((l) => ({ ...l }));
  if (tool === "fibWedge") return FIB_WEDGE_DEFAULT_LEVELS.map((l) => ({ ...l }));
  if (tool === "fibTimeZone") return FIB_TIME_ZONE_DEFAULT_LEVELS.map((l) => ({ ...l }));
  if (tool === "fibSpeedFan") return FIB_SPEED_FAN_DEFAULT_LEVELS.map((l) => ({ ...l }));
  if (tool === "trendFibTime") return TREND_FIB_TIME_DEFAULT_LEVELS.map((l) => ({ ...l }));
  if (tool === "fibCircles" || tool === "fibSpeedArcs") {
    return FIB_RADIAL_DEFAULT_LEVELS.map((l) => ({ ...l }));
  }
  if (tool === "fibExtension") {
    return FIB_EXT_LEVELS.map((value, index) => ({
      value,
      enabled: true,
      color: DEFAULT_FIB_LEVELS[index]?.color ?? fallbackColor,
    }));
  }
  return DEFAULT_FIB_LEVELS.map((l) => ({ ...l }));
}

export const DEFAULT_CHANNEL_LEVELS: readonly ChannelLevelConfig[] = [
  { value: -0.25, enabled: false },
  { value: 0, enabled: true },
  { value: 0.25, enabled: false },
  { value: 0.5, enabled: true },
  { value: 0.75, enabled: false },
  { value: 1, enabled: true },
  { value: 1.25, enabled: false },
] as const;
