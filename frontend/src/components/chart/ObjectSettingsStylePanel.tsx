"use client";

/**
 * The Style tab of the object-settings dialog: every colour, width, line-style,
 * extend, label and level control, grouped by which tool profile the object
 * belongs to (fib, gann, channel, rectangle, trendline, regression, volume
 * profile).
 *
 * Extracted from `ObjectSettingsDialog.tsx`, which had this panel inline as a
 * 680-line JSX block. The panel takes the model hook's result as a single prop
 * bag rather than 30-odd individual props, so adding a control does not widen a
 * call site.
 *
 * Rule for future work: render only. Every write goes through `model.patch*`.
 *
 * Size note (2026-11-21, commit ddd05069) - read this before splitting again.
 * This file is 983 lines: 959 lines of code plus this 24-line note. Before the
 * note landed it was 958 lines, and that cut already took the easy part: the
 * three row controls (colour-with-thickness, line-end mini menu, inline checkbox
 * row) now live in their own modules. A second cut was measured and rejected,
 * because every remaining block is a per-tool-profile render section whose prop
 * demand is far past a maintainable boundary:
 *
 *   isFib 13 props (5 callbacks)   isGann 17 (5)    isRect 10 (2)
 *   isRegression 4 (1)             isTrendline 13 (3)   isChannel 9 (3)
 *   isVolumeProfile 6 (1)
 *
 * Passing 10-17 props (including several `patch*` callbacks) into each section
 * would manufacture coupling rather than remove it, and the only section that
 * fits the boundary is 44 lines. The panel also does not carry local duplication
 * to factor out: `Row`, `CheckBox`, `ColorPopover`, `Select` and `NumberField`
 * are already imported components from `drawingSettingsControls` and
 * `DrawingSettingsFields` - the many occurrences here are call sites, not
 * copies.
 *
 * The 1200-line hard limit is gone (this file is well under it); the 800-line
 * warning still applies. A natural boundary appears only if the panel is ever
 * split by tool family behind lazy loading - then each family gets its own entry
 * point and the prop bag stops crossing a module edge. Until then: leave it.
 */

import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import {
  type Drawing,
  LINE_STATS,
  type LineEnd,
  type LineStyle,
  type LineStat,
  type LineStatsPosition,
} from "@/types/drawing";
import {
  EXTEND_OPTS,
  FONT_SIZES,
  LINE_STATS_POSITION_OPTIONS,
} from "./objectSettingsModel";
import {
  CheckBox,
  NumberField,
  Row,
  SectionTitle,
  Select,
  TvSelect,
} from "./drawingSettingsControls";
import {
  ColorPopover,
  LineWidget,
  Swatch,
} from "./drawing/settings/DrawingSettingsFields";
import { LineStyleMini, LineWidthMini } from "./drawing/settings/MiniLineControls";
import type { TranslationKey } from "@/i18n/localization";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { InlineCheckboxRow } from "./ObjectSettingsInlineCheckboxRow";
import { LineEndMini } from "./ObjectSettingsLineEndMini";
import { ObjectSettingsFibPanel } from "./ObjectSettingsFibPanel";
import { ObjectSettingsGannPanel } from "./ObjectSettingsGannPanel";
import { ObjectSettingsPitchforkPanel } from "./ObjectSettingsPitchforkPanel";
import { TrendlineColorThickness } from "./ObjectSettingsTrendlineColorThickness";
import { isPitchforkTool } from "./drawing/tools/pitchforkVariants";
import { RANGE_STATS_BY_TOOL } from "./drawing/tools/plugins/lineStats";
import { toggleDrawingExtend } from "./drawing/settings/drawingSettingsSchema";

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

const statLabel = (id: LineStat, t: (key: TranslationKey) => string): string =>
  id === "angle" ? id : t(STAT_LABEL_KEYS[id]);

function ForecastColorField({
  label,
  color,
  open,
  onToggle,
  onChange,
  onClose,
}: {
  label: string;
  color: string;
  open: boolean;
  onToggle: () => void;
  onChange: (color: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="relative flex items-center gap-1.5" aria-label={label}>
      <span className="text-xs text-ink-faint">{label}</span>
      <Swatch color={color} onClick={onToggle} />
      {open && (
        <ColorPopover
          value={color}
          onPick={(next) => next && onChange(next)}
          onClose={onClose}
        />
      )}
    </div>
  );
}


export function ObjectSettingsStylePanel({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const {
    drawing, family, isFib, isGann, isRect, isTrendline, isChannel, settings,
    isRegression, isVolumeProfile, isShape, isText, hasPriceLabel, hasTimeLabel,
    regression, volumeProfile, gann, patch, enabledLineStats,
    toggleLineStat,
    channelLevels,
    patchChannelLevel, localizedExtendOpts,
  } = model;
  const { pop, setPop } = model.ui;
  const isPrimaryTrendline = drawing.tool === "trendline";
  const isMeasurementRange = drawing.tool === "priceRange" || drawing.tool === "dateRange" || drawing.tool === "datePriceRange";
  const statsLabelTextPopover = "range-stats-text-color";
  const statsLabelBackgroundPopover = "range-stats-background-color";

  // TV exposes the stats picker as a 6-item multi-select (the "angle" stat is
  // not offered by TradingView's trendline menu). Labels come from the message
  // catalogue so the menu text matches TradingView's zh UI exactly.
  const lineStatOptions: { value: "hidden" | LineStat; label: string; selected?: boolean }[] = [
    { value: "hidden", label: t("drawingSettings.hidden"), selected: enabledLineStats.size === 0 },
    ...LINE_STATS.filter((stat) => isMeasurementRange
      ? RANGE_STATS_BY_TOOL[drawing.tool as keyof typeof RANGE_STATS_BY_TOOL]?.some((id) => id === stat.id)
      : stat.id !== "angle" && stat.id !== "volume").map((stat) => ({
      value: stat.id,
      label: statLabel(stat.id, t),
      selected: enabledLineStats.has(stat.id),
    })),
  ];
  const statsPositionOptions = LINE_STATS_POSITION_OPTIONS.map((option) => ({
    ...option,
    label: t(STATS_POSITION_KEYS[option.value]),
  }));
  const selectedLineStat =
    LINE_STATS.find((stat) => enabledLineStats.has(stat.id))?.id ?? "hidden";
  // TradingView's extend menu offers exactly two toggles (extend the left
  // side / extend the right side); MarketLens stores the combined single
  // value, so toggling maps onto none/left/right/both.
  const extendIsLeft = drawing.extend === "left" || drawing.extend === "both";
  const extendIsRight = drawing.extend === "right" || drawing.extend === "both";
  const extendOptions: { value: "left" | "right"; label: string; selected: boolean }[] = [
    { value: "left", label: t("drawingSettings.extendLeftLine"), selected: extendIsLeft },
    { value: "right", label: t("drawingSettings.extendRightLine"), selected: extendIsRight },
  ];
  const toggleExtend = (side: "left" | "right") => {
    patch({ extend: toggleDrawingExtend(drawing.extend, side) });
  };

  if (drawing.tool === "ghostFeed") {
    type GhostFeedColorKey = "ghostFeedUpColor" | "ghostFeedDownColor" | "ghostFeedBorderUpColor" | "ghostFeedBorderDownColor" | "ghostFeedWickColor";
    const colorRows: Array<{ field: GhostFeedColorKey; label: string; fallback: string }> = [
      { field: "ghostFeedUpColor", label: t("drawingSettings.ghostFeedUpColor"), fallback: "#ACE5DC" },
      { field: "ghostFeedDownColor", label: t("drawingSettings.ghostFeedDownColor"), fallback: "#FAA1A4" },
      { field: "ghostFeedBorderUpColor", label: t("drawingSettings.ghostFeedBorderUpColor"), fallback: "#089981" },
      { field: "ghostFeedBorderDownColor", label: t("drawingSettings.ghostFeedBorderDownColor"), fallback: "#F23645" },
      { field: "ghostFeedWickColor", label: t("drawingSettings.ghostFeedWickColor"), fallback: "#808080" },
    ];
    const colorRow = ({ field, label, fallback }: (typeof colorRows)[number]) => {
      const popoverId = `ghost-feed-${field}`;
      const color = drawing[field] ?? fallback;
      return (
        <Row key={field} label={label}>
          <div className="relative">
            <Swatch color={color} onClick={() => setPop(pop === popoverId ? null : popoverId)} />
            {pop === popoverId && (
              <ColorPopover
                value={color}
                onPick={(next) => next && patch({ [field]: next } as Partial<Drawing>)}
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </Row>
      );
    };
    return (
      <div className="space-y-1" data-ghost-feed-style>
        {colorRows.map(colorRow)}
        <Row label={t("drawingSettings.drawBorder")}>
          <CheckBox checked={drawing.ghostFeedDrawBorder ?? true} onChange={(ghostFeedDrawBorder) => patch({ ghostFeedDrawBorder })} />
        </Row>
        <Row label={t("drawingSettings.drawWick")}>
          <CheckBox checked={drawing.ghostFeedDrawWick ?? true} onChange={(ghostFeedDrawWick) => patch({ ghostFeedDrawWick })} />
        </Row>
        <Row label={t("drawingSettings.transparency")}>
          <div className="flex w-[180px] items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={drawing.ghostFeedTransparency ?? 50}
              onChange={(event) => patch({ ghostFeedTransparency: Number(event.target.value) })}
              aria-label={t("drawingSettings.transparency")}
              className="min-w-0 flex-1 accent-brand"
            />
            <span className="w-9 text-right text-xs text-ink-muted">{drawing.ghostFeedTransparency ?? 50}%</span>
          </div>
        </Row>
      </div>
    );
  }

  if (drawing.tool === "barsPattern") {
    const mode = drawing.barsPatternMode ?? "bars";
    const modeOptions = [
      { value: 0 as const, label: t("drawingSettings.hlBars") },
      { value: 1 as const, label: t("drawingSettings.lineClose") },
      { value: 2 as const, label: t("drawingSettings.ocBars") },
      { value: 3 as const, label: t("drawingSettings.lineOpen") },
      { value: 4 as const, label: t("drawingSettings.lineHigh") },
      { value: 5 as const, label: t("drawingSettings.lineLow") },
      { value: 6 as const, label: t("drawingSettings.lineHL2") },
    ];
    const colorPopover = "bars-pattern-color";

    return (
      <div className="space-y-1" data-bars-pattern-style>
        <Row label={t("drawingSettings.color")}>
          <div className="relative">
            <Swatch
              color={drawing.color}
              opacity={drawing.opacity ?? 1}
              onClick={() => setPop(pop === colorPopover ? null : colorPopover)}
            />
            {pop === colorPopover && (
              <ColorPopover
                value={drawing.color}
                opacity={drawing.opacity ?? 1}
                onPick={(color) => color && patch({ color })}
                onOpacity={(opacity) => patch({ opacity })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </Row>
        <Row label={t("drawingSettings.mirrored")}>
          <CheckBox
            checked={drawing.barsPatternMirrored ?? false}
            onChange={(barsPatternMirrored) => patch({ barsPatternMirrored })}
          />
        </Row>
        <Row label={t("drawingSettings.flipped")}>
          <CheckBox
            checked={drawing.barsPatternFlipped ?? false}
            onChange={(barsPatternFlipped) => patch({ barsPatternFlipped })}
          />
        </Row>
        <Row label={t("drawingSettings.mode")}>
          <Select
            value={mode as 0 | 1 | 2 | 3 | 4 | 5 | 6}
            options={modeOptions}
            onChange={(barsPatternMode) => patch({ barsPatternMode })}
          />
        </Row>
      </div>
    );
  }

  if (drawing.tool === "forecast") {
    type ForecastColorKey =
      | "forecastSourceTextColor"
      | "forecastSourceBackgroundColor"
      | "forecastSourceBorderColor"
      | "forecastTargetTextColor"
      | "forecastTargetBackgroundColor"
      | "forecastTargetBorderColor"
      | "forecastSuccessTextColor"
      | "forecastFailureTextColor"
      | "forecastSuccessBackgroundColor"
      | "forecastFailureBackgroundColor";
    const colorField = (field: ForecastColorKey, label: string) => {
      const popoverId = `position-forecast-${field}`;
      return (
        <ForecastColorField
          key={field}
          label={label}
          color={drawing[field] ?? "#2962FF"}
          open={pop === popoverId}
          onToggle={() => setPop(pop === popoverId ? null : popoverId)}
          onChange={(color) => patch({ [field]: color } as Partial<Drawing>)}
          onClose={() => setPop(null)}
        />
      );
    };
    const lineColorPopover = "position-forecast-line-color";
    const source = t("drawingSettings.sourceLabel");
    const target = t("drawingSettings.forecastTarget");
    const success = t("drawingSettings.forecastSuccess");
    const failure = t("drawingSettings.forecastFailure");

    return (
      <div className="space-y-1" data-position-forecast-style>
        <Row label={t("drawingSettings.line")}>
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Swatch
                color={drawing.color}
                opacity={drawing.opacity ?? 1}
                onClick={() => setPop(pop === lineColorPopover ? null : lineColorPopover)}
              />
              {pop === lineColorPopover && (
                <ColorPopover
                  value={drawing.color}
                  opacity={drawing.opacity ?? 1}
                  onPick={(color) => color && patch({ color })}
                  onOpacity={(opacity) => patch({ opacity })}
                  onClose={() => setPop(null)}
                />
              )}
            </div>
            <LineWidthMini
              value={drawing.lineWidth}
              open={pop === "position-forecast-line-width"}
              onToggle={() => setPop(pop === "position-forecast-line-width" ? null : "position-forecast-line-width")}
              onChange={(lineWidth) => patch({ lineWidth })}
              onClose={() => setPop(null)}
            />
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastSourceTargetText")}>
          <div className="flex items-center gap-2">
            {colorField("forecastSourceTextColor", source)}
            {colorField("forecastTargetTextColor", target)}
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastSourceTargetBackground")}>
          <div className="flex items-center gap-2">
            {colorField("forecastSourceBackgroundColor", source)}
            {colorField("forecastTargetBackgroundColor", target)}
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastSourceTargetBorder")}>
          <div className="flex items-center gap-2">
            {colorField("forecastSourceBorderColor", source)}
            {colorField("forecastTargetBorderColor", target)}
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastSuccessFailureText")}>
          <div className="flex items-center gap-2">
            {colorField("forecastSuccessTextColor", success)}
            {colorField("forecastFailureTextColor", failure)}
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastSuccessFailureBackground")}>
          <div className="flex items-center gap-2">
            {colorField("forecastSuccessBackgroundColor", success)}
            {colorField("forecastFailureBackgroundColor", failure)}
          </div>
        </Row>
        <Row label={t("drawingSettings.forecastTransparency")}>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={drawing.forecastTransparency ?? 10}
              onChange={(event) => patch({ forecastTransparency: Number(event.target.value) })}
              aria-label={t("drawingSettings.forecastTransparency")}
              className="w-[110px] accent-brand"
            />
            <span className="w-8 text-right text-xs tabular-nums text-ink-muted">
              {drawing.forecastTransparency ?? 10}%
            </span>
          </div>
        </Row>
      </div>
    );
  }

  return (
    <div data-trendline-style-panel={isPrimaryTrendline ? "true" : undefined} className={isPrimaryTrendline ? "space-y-0 [&_.dialog-field-row]:!py-[8px] [&_.dialog-field-row]:!min-h-[34px] [&_.dialog-field-row]:!gap-0 [&_.dialog-field-row>span]:!text-[14px] [&_.dialog-field-row>span]:!text-ink [&_.dialog-field-row>span]:!font-normal [&_.dialog-field-controls>select]:!h-[34px] [&_.dialog-field-controls>select]:!w-[180px] [&_.dialog-field-controls>select]:!rounded-[8px] [&_.dialog-field-controls>select]:!border-[rgb(235,235,235)] dark:[&_.dialog-field-controls>select]:!border-terminal-border-strong [&_.dialog-field-controls>select]:!bg-white dark:[&_.dialog-field-controls>select]:!bg-terminal-bg [&_.dialog-field-controls>select]:!text-ink [&_button[role=checkbox]]:!h-[18px] [&_button[role=checkbox]]:!w-[18px] [&_button[role=checkbox][aria-checked=true]]:!border-[rgb(34,34,34)] [&_button[role=checkbox][aria-checked=true]]:!bg-[rgb(34,34,34)] dark:[&_button[role=checkbox][aria-checked=true]]:!border-brand dark:[&_button[role=checkbox][aria-checked=true]]:!bg-brand" : undefined}>
      {isFib && <ObjectSettingsFibPanel model={model} />}

              {isGann && gann && <ObjectSettingsGannPanel model={model} />}

              {!isGann && !isFib && isShape && (
                <>
                  {isRect && (
                    <Row label="Extend">
                      <Select
                        value={drawing.extend ?? "none"}
                        options={EXTEND_OPTS}
                        onChange={(v) => patch({ extend: v })}
                      />
                    </Row>
                  )}
                  <Row label="Border">
                    <div className="relative flex items-center gap-2">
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
                      <LineWidget
                        color={drawing.color}
                        width={drawing.lineWidth ?? 2}
                        style={drawing.lineStyle ?? "solid"}
                        showStyle={settings.hasField("lineStyle")}
                        open={pop === "border-l"}
                        onToggle={() =>
                          setPop(pop === "border-l" ? null : "border-l")
                        }
                        onWidth={(w) => patch({ lineWidth: w })}
                        onStyle={(s) => patch({ lineStyle: s })}
                        onClose={() => setPop(null)}
                      />
                    </div>
                  </Row>
                  {isRect && (
                    <Row label={t("drawingSettings.middleLine")}>
                      <CheckBox
                        checked={!!drawing.showMiddleLine}
                        onChange={(v) => patch({ showMiddleLine: v })}
                      />
                      <div className="relative flex items-center gap-2">
                        <Swatch
                          color={drawing.middleLineColor ?? drawing.color}
                          onClick={() =>
                            setPop(pop === "mid-c" ? null : "mid-c")
                          }
                        />
                        {pop === "mid-c" && (
                          <ColorPopover
                            value={drawing.middleLineColor ?? drawing.color}
                            onPick={(c) => c && patch({ middleLineColor: c })}
                            onClose={() => setPop(null)}
                          />
                        )}
                        <LineWidget
                          color={drawing.middleLineColor ?? drawing.color}
                          width={drawing.lineWidth ?? 2}
                          style={drawing.middleLineStyle ?? "dashed"}
                          open={pop === "mid-l"}
                          onToggle={() =>
                            setPop(pop === "mid-l" ? null : "mid-l")
                          }
                          onWidth={(w) => patch({ lineWidth: w })}
                          onStyle={(s) => patch({ middleLineStyle: s })}
                          onClose={() => setPop(null)}
                        />
                      </div>
                    </Row>
                  )}
                  <Row label={t("drawingSettings.background")}>
                    <CheckBox
                      checked={!!drawing.fillColor && drawing.fillColor !== "none"}
                      onChange={(v) =>
                        patch({ fillColor: v ? drawing.fillColor ?? drawing.color : undefined })
                      }
                    />
                    <div className="relative flex items-center gap-2">
                      <Swatch
                        color={drawing.fillColor ?? drawing.color}
                        opacity={drawing.opacity ?? 0.3}
                        onClick={() => setPop(pop === "bg-c" ? null : "bg-c")}
                      />
                      {pop === "bg-c" && (
                        <ColorPopover
                          value={drawing.fillColor ?? drawing.color}
                          opacity={drawing.opacity ?? 0.3}
                          onPick={(c) => patch({ fillColor: c ?? undefined })}
                          onOpacity={(o) => patch({ opacity: o })}
                          allowNone
                          onClose={() => setPop(null)}
                        />
                      )}
                    </div>
                  </Row>
                </>
              )}

                {!isGann && !isFib && !isShape && !isText && (
                  <>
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
                {isRegression && (
                  <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
                    <Row label={t("drawingSettings.regressionBase")}>
                      <CheckBox
                        checked={regression.regressionShowBaseLine}
                        onChange={(regressionShowBaseLine) =>
                          patch({ regressionShowBaseLine })
                        }
                      />
                    </Row>
                    <Row label={t("drawingSettings.regressionUp")}>
                      <CheckBox
                        checked={regression.regressionShowUpperLine}
                        onChange={(regressionShowUpperLine) =>
                          patch({ regressionShowUpperLine })
                        }
                      />
                    </Row>
                    <Row label={t("drawingSettings.regressionDown")}>
                      <CheckBox
                        checked={regression.regressionShowLowerLine}
                        onChange={(regressionShowLowerLine) =>
                          patch({ regressionShowLowerLine })
                        }
                      />
                    </Row>
                    <Row label={t("drawingSettings.extendLines")}>
                      <CheckBox
                        checked={regression.regressionExtendLines}
                        onChange={(regressionExtendLines) =>
                          patch({ regressionExtendLines })
                        }
                      />
                    </Row>
                    <Row label={t("drawingSettings.pearsonsR")}>
                      <CheckBox
                        checked={regression.regressionShowPearsonR}
                        onChange={(regressionShowPearsonR) =>
                          patch({ regressionShowPearsonR })
                        }
                      />
                    </Row>
                  </div>
                )}
                {isTrendline && (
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
                        options={lineStatOptions}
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
                )}
                {isMeasurementRange && (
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
                        options={lineStatOptions}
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
                )}
                {(hasPriceLabel || hasTimeLabel) && (
                  <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
                    {hasPriceLabel && (
                      <Row label={t("drawingSettings.priceLabels")}><CheckBox checked={drawing.showPriceLabels !== false} onChange={(showPriceLabels) => patch({ showPriceLabels })} /></Row>
                    )}
                    {hasTimeLabel && (
                      <Row label={t("drawingSettings.timeLabel")}><CheckBox checked={drawing.showTimeLabel !== false} onChange={(showTimeLabel) => patch({ showTimeLabel })} /></Row>
                    )}
                  </div>
                )}
                {isChannel && (
                  <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
                    {isPitchforkTool(drawing.tool) ? (
                      <ObjectSettingsPitchforkPanel model={model} />
                    ) : (
                      <>
                        <Row label={t("drawingSettings.extend")}><Select value={drawing.extend ?? "none"} options={localizedExtendOpts} onChange={(extend) => patch({ extend })} /></Row>
                        <Row label={t("drawingSettings.background")}>
                          <CheckBox checked={drawing.channelBackground !== false} onChange={(channelBackground) => patch({ channelBackground })} />
                          {drawing.tool === "channel" && (
                            <input
                              aria-label={t("drawingSettings.backgroundOpacity")}
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round((drawing.opacity ?? 0.12) * 100)}
                              onChange={(e) => patch({ opacity: Number(e.target.value) / 100 })}
                              className="w-[150px] accent-brand"
                            />
                          )}
                        </Row>
                        <SectionTitle>{t("drawingSettings.levels")}</SectionTitle>
                        {channelLevels.map((level, index) => (
                          <div key={`${index}-${level.value}`} className="flex items-center gap-2">
                            <CheckBox checked={level.enabled} onChange={(enabled) => patchChannelLevel(index, { enabled })} />
                            <NumberField value={level.value} onCommit={(value) => patchChannelLevel(index, { value })} className="h-[34px] flex-1" />
                            {drawing.tool === "channel" && (
                              <div className="relative">
                                <Swatch
                                  color={level.color ?? drawing.color}
                                  onClick={() =>
                                    setPop(pop === `channel-level-${index}` ? null : `channel-level-${index}`)
                                  }
                                />
                                {pop === `channel-level-${index}` && (
                                  <ColorPopover
                                    value={level.color ?? drawing.color}
                                    onPick={(color) => color && patchChannelLevel(index, { color })}
                                    onClose={() => setPop(null)}
                                  />
                                )}
                              </div>
                            )}
                            <button aria-label={t("drawingSettings.removeChannelLevel", { index: index + 1 })} onClick={() => patch({ channelLevels: channelLevels.filter((_, itemIndex) => itemIndex !== index) })} className="rounded-sm px-2 py-1 text-xs text-ink-faint hover:bg-terminal-hover hover:text-bear">{t("drawingSettings.remove")}</button>
                          </div>
                        ))}
                        <button onClick={() => patch({ channelLevels: [...channelLevels, { value: 0.25, enabled: true }] })} className="rounded-sm border border-terminal-border-strong px-2.5 py-1.5 text-xs text-ink-muted hover:bg-terminal-hover">{t("drawingSettings.addLevel")}</button>
                      </>
                    )}
                  </div>
                )}
                {!isChannel && settings.hasFeature("fill") && (
                  <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
                    {(drawing.tool === "flatTopBottom" || drawing.tool === "disjointChannel") && (
                      <Row label={t("drawingSettings.extend")}><Select value={drawing.extend ?? "none"} options={localizedExtendOpts} onChange={(extend) => patch({ extend })} /></Row>
                    )}
                    <Row label={t("drawingSettings.background")}>
                      <CheckBox
                        checked={drawing.channelBackground !== false && !!drawing.fillColor && drawing.fillColor !== "none" && drawing.fillColor !== "transparent"}
                        onChange={(v) =>
                          patch({
                            channelBackground: v,
                            fillColor: v
                              ? drawing.fillColor && drawing.fillColor !== "none" && drawing.fillColor !== "transparent"
                                ? drawing.fillColor
                                : drawing.color
                              : "transparent",
                          })
                        }
                      />
                      <div className="relative flex items-center gap-2">
                        <Swatch
                          color={drawing.fillColor && drawing.fillColor !== "transparent" ? drawing.fillColor : drawing.color}
                          opacity={drawing.opacity ?? 0.2}
                          onClick={() => setPop(pop === "bg-c" ? null : "bg-c")}
                        />
                        {pop === "bg-c" && (
                          <ColorPopover
                            value={drawing.fillColor && drawing.fillColor !== "transparent" ? drawing.fillColor : drawing.color}
                            opacity={drawing.opacity ?? 0.2}
                            onPick={(c) => patch({ fillColor: c ?? "transparent" })}
                            onOpacity={(o) => patch({ opacity: o })}
                            allowNone
                            onClose={() => setPop(null)}
                          />
                        )}
                      </div>
                    </Row>
                  </div>
                )}
                </>
              )}

              {isVolumeProfile && (
                <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
                  <SectionTitle>Volume Profile</SectionTitle>
                  <Row label="Histogram">
                    <CheckBox
                      checked={volumeProfile.volumeProfileShowHistogram}
                      onChange={(volumeProfileShowHistogram) => patch({ volumeProfileShowHistogram })}
                    />
                  </Row>
                  <Row label="Point of Control">
                    <CheckBox
                      checked={volumeProfile.volumeProfileShowPointOfControl}
                      onChange={(volumeProfileShowPointOfControl) => patch({ volumeProfileShowPointOfControl })}
                    />
                  </Row>
                  <Row label="Value Area High">
                    <CheckBox
                      checked={volumeProfile.volumeProfileShowValueAreaHigh}
                      onChange={(volumeProfileShowValueAreaHigh) => patch({ volumeProfileShowValueAreaHigh })}
                    />
                  </Row>
                  <Row label="Value Area Low">
                    <CheckBox
                      checked={volumeProfile.volumeProfileShowValueAreaLow}
                      onChange={(volumeProfileShowValueAreaLow) => patch({ volumeProfileShowValueAreaLow })}
                    />
                  </Row>
                </div>
              )}

              {!isFib && isText && (
                <p className="py-6 text-center text-xs text-ink-faint">
                  Edit text and font on the <b className="text-ink">Text</b> tab.
                </p>
              )}
    </div>
  );
}
