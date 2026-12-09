"use client";

import { useState } from "react";
import type {
  ChannelLevelConfig,
  Drawing,
  FibAlignH,
  FibAlignV,
  FibLevelConfig,
  FibTextMode,
  LineStatsPosition,
  RegressionTrendSource,
  VolumeProfilePlacement,
  VolumeProfileVolumeMode,
} from "@/types/drawing";
import {
  DEFAULT_CHANNEL_LEVELS,
  DEFAULT_FIB_LEVELS,
  defaultFibLevelsForTool,
} from "@/types/drawing";
import type { GannConfig, GannLevelConfig } from "@/types/gann";
import { resolveGannConfig } from "@/types/gann";
import { getDrawingSettingsSchema } from "./drawing/settings/drawingSettingsSchema";
import { NumberField, Row } from "./drawingSettingsControls";
import { DRAWING_FONT_SIZES } from "./drawingFontSizes";
import {
  CheckBox,
  ColorPopover,
  LineWidget,
  Select,
  Swatch,
} from "./drawing/settings/DrawingSettingsFields";

/**
 * Presentation model for the drawing object-settings dialog: the option tables
 * its selects render from, the per-field normalisers that fill in defaults for
 * legacy drawings, and the Gann price/time level editor.
 *
 * Extracted from `ObjectSettingsDialog.tsx` so the dialog body reads as wiring
 * and layout, while the option vocabulary and the "defaults for missing data"
 * rules sit together where they can be reviewed as one unit.
 */

export const FONT_SIZES = DRAWING_FONT_SIZES;
export const EXTEND_OPTS: { value: NonNullable<Drawing["extend"]>; label: string }[] = [
  { value: "none", label: "Don't extend" },
  { value: "left", label: "Extend left" },
  { value: "right", label: "Extend right" },
  { value: "both", label: "Extend both" },
];
export const V_ALIGN: { value: NonNullable<Drawing["textVAlign"]>; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "middle", label: "Middle" },
  { value: "bottom", label: "Bottom" },
];
export const H_ALIGN: { value: NonNullable<Drawing["textHAlign"]>; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

export const FIB_LEVEL_MODES: { value: FibTextMode; label: string }[] = [
  { value: "values", label: "Values" },
  { value: "percent", label: "Percents" },
];
export const FIB_H_ALIGN: { value: FibAlignH; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];
export const FIB_V_ALIGN: { value: FibAlignV; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "middle", label: "Middle" },
  { value: "bottom", label: "Bottom" },
];
export const LINE_STATS_POSITION_OPTIONS: { value: LineStatsPosition; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "auto", label: "Auto" },
];
export const REGRESSION_SOURCE_OPTIONS: {
  value: RegressionTrendSource;
  label: string;
}[] = [
  { value: "open", label: "Open" },
  { value: "high", label: "High" },
  { value: "low", label: "Low" },
  { value: "close", label: "Close" },
  { value: "hl2", label: "(H+L)/2" },
  { value: "hlc3", label: "(H+L+C)/3" },
  { value: "ohlc4", label: "(O+H+L+C)/4" },
  { value: "hlcc4", label: "(H+L+C+C)/4" },
];
export const VOLUME_PROFILE_PLACEMENT_OPTIONS: {
  value: VolumeProfilePlacement;
  label: string;
}[] = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];
export const VOLUME_PROFILE_MODE_OPTIONS: {
  value: VolumeProfileVolumeMode;
  label: string;
}[] = [
  { value: "total", label: "Total" },
  { value: "up-down", label: "Up/Down" },
  { value: "delta", label: "Delta" },
];

export type Tab = "inputs" | "style" | "text" | "coordinates" | "visibility";

export function normalizedFibLevels(d: Drawing): FibLevelConfig[] {
  // A saved fibLevels array is authoritative: this keeps add/remove actions
  // meaningful instead of silently re-adding defaults when the array shrinks.
  if (d.fibLevels?.length) {
    // Retracement keeps the historical "merge with the fixed 24-level
    // vocabulary" behaviour; extension-family objects may add/remove rows.
    if (d.tool === "fibRetracement" || d.tool === "fib") {
      return DEFAULT_FIB_LEVELS.map((base, index) => {
        const custom = d.fibLevels?.[index];
        return {
          ...base,
          ...(custom ?? {}),
          value: Number.isFinite(custom?.value) ? custom!.value : base.value,
          color: custom?.color || base.color,
          enabled: custom?.enabled ?? base.enabled,
        };
      });
    }
    const toolDefaults = defaultFibLevelsForTool(d.tool, d.color);
    return d.fibLevels.map((level, index) => {
      const base = toolDefaults[index] ?? DEFAULT_FIB_LEVELS[index] ?? {
        value: level.value,
        enabled: true,
        color: d.color,
      };
      return {
        ...base,
        ...level,
        value: Number.isFinite(level.value) ? level.value : base.value,
        color: level.color || base.color,
        enabled: level.enabled ?? base.enabled,
      };
    });
  }
  return defaultFibLevelsForTool(d.tool, d.color);
}

export function normalizedChannelLevels(d: Drawing): ChannelLevelConfig[] {
  const source = d.channelLevels?.length ? d.channelLevels : DEFAULT_CHANNEL_LEVELS;
  return source
    .filter((level) => Number.isFinite(level.value))
    .map((level) => ({ ...level, enabled: level.enabled !== false }));
}

export function normalizedGannConfig(
  d: Drawing,
  family: NonNullable<ReturnType<typeof getDrawingSettingsSchema>["gannFamily"]>,
): GannConfig {
  return resolveGannConfig(d.gann, family);
}

export function GannGridLevelEditor({
  id,
  level,
  fallbackColor,
  fallbackWidth,
  fallbackStyle,
  openPopover,
  onPopoverChange,
  onPatch,
}: {
  id: string;
  level: GannLevelConfig;
  fallbackColor: string;
  fallbackWidth: number;
  fallbackStyle: NonNullable<Drawing["lineStyle"]>;
  openPopover: string | null;
  onPopoverChange: (value: string | null) => void;
  onPatch: (patch: Partial<GannLevelConfig>) => void;
}) {
  const color = level.color ?? fallbackColor;
  const colorPopover = `${id}-color`;
  const linePopover = `${id}-line`;
  return (
    <div className="flex items-center gap-2 py-1">
      <CheckBox
        checked={level.enabled}
        onChange={(enabled) => onPatch({ enabled })}
      />
      <NumberField
        value={level.value}
        onCommit={(value) => onPatch({ value })}
        className="h-[30px] w-[76px]"
      />
      <div className="relative">
        <Swatch
          color={color}
          opacity={level.opacity ?? 1}
          onClick={() => onPopoverChange(
            openPopover === colorPopover ? null : colorPopover,
          )}
        />
        {openPopover === colorPopover && (
          <ColorPopover
            value={color}
            opacity={level.opacity ?? 1}
            onPick={(next) => next && onPatch({ color: next })}
            onOpacity={(opacity) => onPatch({ opacity })}
            onClose={() => onPopoverChange(null)}
          />
        )}
      </div>
      <LineWidget
        color={color}
        width={level.lineWidth ?? fallbackWidth}
        style={level.lineStyle ?? fallbackStyle}
        open={openPopover === linePopover}
        onToggle={() => onPopoverChange(
          openPopover === linePopover ? null : linePopover,
        )}
        onWidth={(lineWidth) => onPatch({ lineWidth })}
        onStyle={(lineStyle) => onPatch({ lineStyle })}
        onClose={() => onPopoverChange(null)}
      />
    </div>
  );
}
