"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { cn } from "@/utils/cn";
import { Row } from "./drawingSettingsControls";
import { ColorPopover, LineWidget, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { LineStyleMini, LineWidthMini } from "./drawing/settings/MiniLineControls";
import { LineEndMini } from "./ObjectSettingsLineEndMini";
import { TrendlineColorThickness } from "./ObjectSettingsTrendlineColorThickness";

export function ObjectSettingsLineControlsRow({ model, isPrimaryTrendline }: { model: ObjectSettingsModel; isPrimaryTrendline: boolean }) {
  const { t } = useI18n();
  const { drawing, patch } = model;
  const { pop, setPop } = model.ui;
  return (
      <Row
        label={t("drawingSettings.line")}
        className={isPrimaryTrendline ? "!gap-0 !py-[8px] !min-h-[34px]" : undefined}
        labelClassName={isPrimaryTrendline ? "!w-[76px] !text-[14px]" : undefined}
        controlsClassName={isPrimaryTrendline ? "!min-w-0 !flex-nowrap !gap-2 [&_button]:!rounded-[8px] [&_button]:!border-[rgb(235,235,235)] [&_[aria-label='Line_width']]:!rounded-[8px] [&_[aria-label='Line_style']]:!rounded-[8px] [&_[aria-label='Line_width']]:!w-[38px] [&_[aria-label='Line_width']]:!h-[34px] [&_[aria-label='Line_style']]:!w-[42px] [&_[aria-label='Line_style']]:!h-[34px] [&_[aria-label='Start_point_style']]:!h-[34px] [&_[aria-label='End_point_style']]:!h-[34px]" : undefined}
      >
        <div className={cn("relative flex items-center gap-2", isPrimaryTrendline && "gap-2")}>
          {/* TV line-shape row: ONE color-with-thickness control
              (popover = palette / thickness / line-style radios)
              plus the two endpoint dropdowns. Non-trendline tools
              keep the separate swatch + width + style controls. */}
          {isPrimaryTrendline ? (
            <TrendlineColorThickness
              color={drawing.color}
              lineWidth={drawing.lineWidth ?? 2}
              lineStyle={drawing.lineStyle ?? "solid"}
              open={pop === "border-c"}
              onToggle={() => setPop(pop === "border-c" ? null : "border-c")}
              onClose={() => setPop(null)}
              onColorChange={(c) => patch({ color: c })}
              onWidthChange={(lineWidth) => patch({ lineWidth })}
              onStyleChange={(lineStyle) => patch({ lineStyle })}
            />
          ) : (
            <>
              <Swatch
                color={drawing.color}
                onClick={() =>
                  setPop(pop === "border-c" ? null : "border-c")
                }
              />
              {pop === "border-c" && (
                <ColorPopover
                  value={drawing.color}
                  onPick={(c) => c && patch({ color: c })}
                  onClose={() => setPop(null)}
                />
              )}
              <LineWidthMini
                value={drawing.lineWidth ?? 2}
                open={pop === "border-w"}
                onToggle={() =>
                  setPop(pop === "border-w" ? null : "border-w")
                }
                onChange={(lineWidth) => patch({ lineWidth })}
                onClose={() => setPop(null)}
              />
              <LineStyleMini
                value={drawing.lineStyle ?? "solid"}
                open={pop === "border-s"}
                onToggle={() =>
                  setPop(pop === "border-s" ? null : "border-s")
                }
                onChange={(lineStyle) => patch({ lineStyle })}
                onClose={() => setPop(null)}
              />
            </>
          )}
          {isPrimaryTrendline && (
            <>
              <LineEndMini
                side="start"
                value={drawing.lineStart ?? "normal"}
                open={pop === "trendline-start"}
                onToggle={() => setPop(pop === "trendline-start" ? null : "trendline-start")}
                onChange={(lineStart) => patch({ lineStart })}
                onClose={() => setPop(null)}
              />
              <LineEndMini
                side="end"
                value={drawing.lineEnd ?? "normal"}
                open={pop === "trendline-end"}
                onToggle={() => setPop(pop === "trendline-end" ? null : "trendline-end")}
                onChange={(lineEnd) => patch({ lineEnd })}
                onClose={() => setPop(null)}
              />
            </>
          )}
      </div>
    </Row>
  );
}
