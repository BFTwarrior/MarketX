"use client";

import { useI18n } from "@/hooks/useI18n";
import { LINE_STATS } from "@/types/drawing";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, Row, Select, TvSelect } from "./drawingSettingsControls";
import { ColorPopover, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { InlineCheckboxRow } from "./ObjectSettingsInlineCheckboxRow";
import { FONT_SIZES } from "./objectSettingsModel";
import { toggleDrawingExtend } from "./drawing/settings/drawingSettingsSchema";
import { lineStatOptions } from "./objectSettingsStyleStatsModel";

export function ObjectSettingsRangeStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, enabledLineStats, toggleLineStat, patch } = model;
  const { pop, setPop } = model.ui;
  const statsLabelTextPopover = "range-stats-text-color";
  const statsLabelBackgroundPopover = "range-stats-background-color";
  const lineStatOptionsForTool = lineStatOptions(drawing.tool, true, enabledLineStats, t);
  const selectedLineStat = LINE_STATS.find((stat) => enabledLineStats.has(stat.id))?.id ?? "hidden";
  const extendIsLeft = drawing.extend === "left" || drawing.extend === "both";
  const extendIsRight = drawing.extend === "right" || drawing.extend === "both";
  const toggleExtend = (side: "left" | "right") => patch({ extend: toggleDrawingExtend(drawing.extend, side) });
  return (
    <div className="mt-2 space-y-1 border-t border-terminal-border pt-2">
      {drawing.tool !== "datePriceRange" && (
        <>
          <InlineCheckboxRow
            label={t(drawing.tool === "dateRange" ? "drawingSettings.extendTop" : "drawingSettings.extendLeftLine")}
            checked={extendIsLeft}
            onChange={(checked) => checked !== extendIsLeft && toggleExtend("left")}
          />
          <InlineCheckboxRow
            label={t(drawing.tool === "dateRange" ? "drawingSettings.extendBottom" : "drawingSettings.extendRightLine")}
            checked={extendIsRight}
            onChange={(checked) => checked !== extendIsRight && toggleExtend("right")}
          />
        </>
      )}
      <div className="flex h-[32px] items-center">
        <div className="text-xs font-normal leading-4 text-[rgb(112,112,112)]">
          {t("drawingSettings.info")}
        </div>
      </div>
      <Row label={t("drawingSettings.stats")}>
        <TvSelect
          value={selectedLineStat}
          label={t("drawingSettings.stats")}
          width={180}
          closeOnSelect={false}
          options={lineStatOptionsForTool}
          onSelect={(value) => {
            if (value === "hidden") {
              patch({ lineStats: [], showStats: undefined });
            } else {
              toggleLineStat(value, !enabledLineStats.has(value));
            }
          }}
        />
      </Row>
      <Row label={t("drawingSettings.statsLabel")}>
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Swatch
              color={drawing.statsLabelTextColor ?? "#ffffff"}
              onClick={() => setPop(pop === statsLabelTextPopover ? null : statsLabelTextPopover)}
            />
            {pop === statsLabelTextPopover && (
              <ColorPopover
                value={drawing.statsLabelTextColor ?? "#ffffff"}
                onPick={(color) => color && patch({ statsLabelTextColor: color })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
          <input
            aria-label={t("drawingSettings.statsLabelOpacity")}
            type="range"
            min={0}
            max={100}
            value={Math.round((drawing.statsLabelOpacity ?? 1) * 100)}
            onChange={(event) => patch({ statsLabelOpacity: Number(event.target.value) / 100 })}
            className="w-[72px] accent-brand"
          />
          <Select
            value={drawing.statsLabelFontSize ?? 11}
            options={FONT_SIZES.map((size) => ({ value: size, label: String(size) }))}
            onChange={(statsLabelFontSize) => patch({ statsLabelFontSize })}
            className="w-[64px]"
          />
        </div>
      </Row>
      <Row label={t("drawingSettings.statsLabelBackground")}>
        <div className="flex items-center gap-1.5">
          <CheckBox
            checked={drawing.statsLabelBackground !== false}
            onChange={(statsLabelBackground) => patch({ statsLabelBackground })}
          />
          <div className="relative">
            <Swatch
              color={drawing.statsLabelBackgroundColor ?? drawing.color}
              onClick={() => setPop(pop === statsLabelBackgroundPopover ? null : statsLabelBackgroundPopover)}
            />
            {pop === statsLabelBackgroundPopover && (
              <ColorPopover
                value={drawing.statsLabelBackgroundColor ?? drawing.color}
                onPick={(color) => color && patch({ statsLabelBackgroundColor: color })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
          <input
            aria-label={t("drawingSettings.statsLabelBackgroundOpacity")}
            type="range"
            min={0}
            max={100}
            value={Math.round((drawing.statsLabelBackgroundOpacity ?? 0.9) * 100)}
            onChange={(event) => patch({ statsLabelBackgroundOpacity: Number(event.target.value) / 100 })}
            className="w-[72px] accent-brand"
          />
        </div>
      </Row>
    </div>
  );
}
