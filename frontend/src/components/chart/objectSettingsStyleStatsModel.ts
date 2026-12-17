import { LINE_STATS, type LineStat, type LineStatsPosition } from "@/types/drawing";
import type { TranslationKey } from "@/i18n/localization";
import { LINE_STATS_POSITION_OPTIONS } from "./objectSettingsModel";
import { RANGE_STATS_BY_TOOL } from "./drawing/tools/plugins/lineStats";

const STATS_POSITION_KEYS: Record<LineStatsPosition, TranslationKey> = {
  left: "drawingSettings.left",
  center: "drawingSettings.center",
  right: "drawingSettings.right",
  auto: "drawingSettings.auto",
};

const STAT_LABEL_KEYS: Record<Exclude<LineStat, "angle">, TranslationKey> = {
  priceRange: "drawingSettings.statPriceRange",
  percentChange: "drawingSettings.statPercentChange",
  pips: "drawingSettings.statPips",
  barsRange: "drawingSettings.statBarsRange",
  dateTimeRange: "drawingSettings.statDateTimeRange",
  volume: "drawingSettings.statVolume",
  distance: "drawingSettings.statDistance",
};

export function lineStatOptions(
  tool: string,
  measurementRange: boolean,
  enabled: Set<LineStat>,
  t: (key: TranslationKey) => string,
) {
  return [
    { value: "hidden" as const, label: t("drawingSettings.hidden"), selected: enabled.size === 0 },
    ...LINE_STATS.filter((stat) => measurementRange
      ? RANGE_STATS_BY_TOOL[tool as keyof typeof RANGE_STATS_BY_TOOL]?.some((id) => id === stat.id)
      : stat.id !== "angle" && stat.id !== "volume").map((stat) => ({
      value: stat.id,
      label: stat.id === "angle" ? stat.id : t(STAT_LABEL_KEYS[stat.id]),
      selected: enabled.has(stat.id),
    })),
  ];
}

export function lineStatsPositionOptions(t: (key: TranslationKey) => string) {
  return LINE_STATS_POSITION_OPTIONS.map((option) => ({
    ...option,
    label: t(STATS_POSITION_KEYS[option.value]),
  }));
}
