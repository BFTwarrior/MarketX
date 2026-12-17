"use client";

import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { LINE_STATS } from "@/types/drawing";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { InlineCheckboxRow } from "./ObjectSettingsInlineCheckboxRow";
import { Row, TvSelect } from "./drawingSettingsControls";
import { toggleDrawingExtend } from "./drawing/settings/drawingSettingsSchema";
import { lineStatOptions, lineStatsPositionOptions } from "./objectSettingsStyleStatsModel";

export function ObjectSettingsTrendlineStyleSection({ model, isPrimaryTrendline }: { model: ObjectSettingsModel; isPrimaryTrendline: boolean }) {
  const { t } = useI18n();
  const { drawing, enabledLineStats, toggleLineStat, patch, localizedExtendOpts } = model;
  const lineStatOptionsForTool = lineStatOptions(drawing.tool, false, enabledLineStats, t);
  const statsPositionOptions = lineStatsPositionOptions(t);
  const selectedLineStat = LINE_STATS.find((stat) => enabledLineStats.has(stat.id))?.id ?? "hidden";
  const extendIsLeft = drawing.extend === "left" || drawing.extend === "both";
  const extendIsRight = drawing.extend === "right" || drawing.extend === "both";
  const extendOptions = [
    { value: "left" as const, label: t("drawingSettings.extendLeftLine"), selected: extendIsLeft },
    { value: "right" as const, label: t("drawingSettings.extendRightLine"), selected: extendIsRight },
  ];
  const toggleExtend = (side: "left" | "right") => patch({ extend: toggleDrawingExtend(drawing.extend, side) });
  return (
    <>
      <div className="mt-0 space-y-0 border-t-0 pt-0">
        {(drawing.tool === "trendline" || drawing.tool === "trendAngle") && (
          <Row label={t("drawingSettings.extend")}>
            <TvSelect
              value={"left"}
              displayLabel={localizedExtendOpts.find((option) => option.value === (drawing.extend ?? "none"))?.label}
              label={t("drawingSettings.extend")}
              width={180}
              options={extendOptions}
              onSelect={(side) => toggleExtend(side)}
            />
          </Row>
        )}
        <InlineCheckboxRow label={t("drawingSettings.midpoint")} checked={drawing.showMidpoint === true} onChange={(showMidpoint) => patch({ showMidpoint })} />
        <InlineCheckboxRow label={t("drawingSettings.priceLabels")} checked={!!drawing.showPriceLabels} onChange={(showPriceLabels) => patch({ showPriceLabels })} />
        {/* TV groups the stats block under a small INFO heading.
            Live measurement (2026-11-14): the heading is a 32px
            cell with its 11px grey text vertically centred, not a
            padded line box. */}
        <div
          className={cn(
            "border-t border-terminal-border",
            isPrimaryTrendline ? "flex h-[32px] items-center" : "mt-2 pb-2 pt-0",
          )}
        >
          <div className="text-xs font-normal leading-4 text-[rgb(112,112,112)]">
            {t("drawingSettings.info")}
          </div>
        </div>
        <Row label={t("drawingSettings.stats")}>
          <TvSelect
            value={selectedLineStat === "angle" ? "hidden" : selectedLineStat}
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
        <Row label={t("drawingSettings.statsPosition")}>
          <TvSelect
            value={drawing.lineStatsPosition ?? "auto"}
            label={t("drawingSettings.statsPosition")}
            width={180}
            options={statsPositionOptions}
            onSelect={(lineStatsPosition) => patch({ lineStatsPosition })}
          />
        </Row>
        <InlineCheckboxRow
          label={t("drawingSettings.alwaysShowStats")}
          checked={drawing.alwaysShowLineStats ?? drawing.showStats === true}
          onChange={(alwaysShowLineStats) => patch({ alwaysShowLineStats })}
        />
        {/* TV closes the style tab with a 16px spacer before the
            32px gap that precedes the footer. */}
        <div className="h-4" aria-hidden />
        {/* Anchor sizes stay in the data model (endpointRadius /
            midpointRadius drive the renderer), but TradingView's
            dialog has no such rows, so the panel must not add any.
            User instruction 2026-11-14: "if TradingView doesn't
            have it, we don't either". */}
      </div>
    </>
  );
}
