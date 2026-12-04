import type { ChartLayoutPreset } from "@/store/replayLayoutStore";

import { CHART_LAYOUT_DEFINITIONS, chartLayoutGeometry } from "../chart/chartLayoutGeometry";
import { LAYOUT_GLYPH_ORDER, layoutGlyphDividers } from "./layoutGlyphGeometry";

export const LAYOUT_MENU_PRESETS = LAYOUT_GLYPH_ORDER.map(preset => ({
  preset,
  label: preset === "single" ? "Single" : preset.replaceAll("_", " "),
  zhLabel: CHART_LAYOUT_DEFINITIONS[preset].label,
  count: chartLayoutGeometry(preset).count,
}));

const ZH_LAYOUT_MENU_COPY: Readonly<Record<string, string>> = {
  "Chart arrangement": "图表布局",
  "Sync to all charts": "同步到所有图表",
  "Symbol": "商品代码",
  "Interval": "周期",
  "Crosshair": "十字线",
  "Time": "时间",
  "Date range": "日期范围",
  "Replay scope": "回放范围",
  "Current chart": "当前图表",
  "All charts": "所有图表",
  "Saved layouts": "已保存的布局",
  "Cloud layouts unavailable": "云端布局不可用",
  "No saved layouts": "暂无已保存布局",
  "Layout": "布局",
  "Save layout": "保存布局",
  "Layout name": "布局名称",
  "My layout": "我的布局",
  "Save current as…": "将当前布局另存为…",
  "Update selected": "更新所选布局",
  "Make selected default": "设为默认布局",
  "Delete selected": "删除所选布局",
  "Delete layout": "删除布局",
  "This saved layout will be removed from your workspace.": "将从工作区移除此已保存的布局。",
  "Download image": "下载图片",
  "Copy image": "复制图片",
};

export function layoutMenuLabel(english: keyof typeof ZH_LAYOUT_MENU_COPY, language: string): string {
  return language.startsWith("zh") ? ZH_LAYOUT_MENU_COPY[english] : english;
}

export function LayoutPresetGlyph({ preset }: { preset: ChartLayoutPreset }) {
  const compact = preset === "four_left_pair" || preset === "four_right_pair";
  return (
    <svg data-layout-preset={preset} aria-hidden="true" width={compact ? 19 : 21} height={compact ? 17 : 19} viewBox={compact ? "0 0 19 17" : "-1 -1 21 19"} fill="currentColor">
      <path fillRule="evenodd" d="M2.5 0h14A2.5 2.5 0 0 1 19 2.5v12a2.5 2.5 0 0 1-2.5 2.5h-14A2.5 2.5 0 0 1 0 14.5v-12A2.5 2.5 0 0 1 2.5 0ZM1 2.5v12c0 .83.67 1.5 1.5 1.5h14c.83 0 1.5-.67 1.5-1.5v-12c0-.83-.67-1.5-1.5-1.5h-14C1.67 1 1 1.67 1 2.5Z" />
      {layoutGlyphDividers(preset).map(([x, y, width, height], index) => (
        <rect key={index} x={x} y={y} width={width} height={height} />
      ))}
    </svg>
  );
}
