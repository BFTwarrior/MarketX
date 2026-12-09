"use client";

import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { useI18n } from "@/hooks/useI18n";
import type { FibAlignH, FibAlignV, FibLevelConfig } from "@/types/drawing";
import {
  CheckBox,
  NumberField,
  Row,
  Select,
} from "./drawingSettingsControls";
import {
  ColorPopover,
  LineWidget,
  Swatch,
} from "./drawing/settings/DrawingSettingsFields";
import { FONT_SIZES } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

/** Tool-specific Fibonacci capabilities mirroring TradingView's Style panels. */
function resolveFibLayout(tool: string) {
  const isSpiral = tool === "fibSpiral";
  const isPitchfan = tool === "pitchfan";
  const isTimeZone = tool === "fibTimeZone";
  const isTrendFibTime = tool === "trendFibTime";
  const isSpeedFan = tool === "fibSpeedFan";
  const isCircles = tool === "fibCircles";
  const isSpeedArcs = tool === "fibSpeedArcs";
  const isWedge = tool === "fibWedge";
  const isChannel = tool === "fibChannel";
  const isStandard = !isSpiral && !isPitchfan && !isTimeZone && !isTrendFibTime && !isSpeedFan && !isCircles && !isSpeedArcs && !isWedge && !isChannel;

  return {
    isSpiral,
    isPitchfan,
    isTimeZone,
    isTrendFibTime,
    isSpeedFan,
    isCircles,
    isSpeedArcs,
    isWedge,
    isChannel,
    showTrendLine: isStandard || isPitchfan || isTrendFibTime || isCircles || isSpeedArcs || isWedge,
    showLevelsLine: isStandard || isChannel,
    showExtend: isStandard || isChannel,
    editableLevels: tool === "fibExtension",
    showReverse: isStandard || isSpeedFan,
    showPrices: isStandard || isChannel,
    showLevelsToggle: isStandard || isChannel || isCircles || isSpeedArcs || isWedge,
    showLevelsFormatSelect: isStandard || isChannel,
    showAlignLabels: isStandard || isChannel || isTimeZone || isTrendFibTime,
    showTextAlign: isStandard,
    showFontSize: isStandard || isChannel,
    showLogScale: isStandard,
  };
}

function FibLevelsList({
  levels,
  editable,
  pop,
  setPop,
  patchLevel,
  addLevel,
  removeLevel,
}: {
  levels: FibLevelConfig[];
  editable: boolean;
  pop: string | null;
  setPop: (next: string | null) => void;
  patchLevel: (index: number, next: Partial<FibLevelConfig>) => void;
  addLevel: () => void;
  removeLevel: (index: number) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {editable && (
        <div className="flex items-center justify-between py-1">
          <span className="text-xs font-medium text-ink-muted">{t("drawingSettings.levels")}</span>
          <button
            type="button"
            aria-label={t("drawingSettings.addFibLevel")}
            title={t("drawingSettings.addFibLevel")}
            onClick={addLevel}
            className="flex h-6 w-6 items-center justify-center rounded-sm border border-terminal-border-strong text-ink-muted hover:border-brand hover:text-brand"
          >
            <Plus size={13} />
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-y-2 py-2">
        {levels.map((level, index) => (
          <div key={`${index}-${level.value}`} className="flex items-center gap-2">
            <CheckBox
              checked={level.enabled}
              onChange={(enabled) => patchLevel(index, { enabled })}
            />
            <NumberField
              value={Number(level.value)}
              onCommit={(value) => patchLevel(index, { value })}
              className={cn("h-[34px] w-[98px]", !level.enabled && "opacity-45")}
            />
            <div className="relative">
              <Swatch
                color={level.color}
                onClick={() => setPop(pop === `fib-level-${index}` ? null : `fib-level-${index}`)}
              />
              {pop === `fib-level-${index}` && (
                <ColorPopover
                  value={level.color}
                  onPick={(color) => color && patchLevel(index, { color })}
                  onClose={() => setPop(null)}
                />
              )}
            </div>
            <input
              aria-label={t("drawingSettings.fibLevelTextAria", { index: index + 1 })}
              value={level.text ?? ""}
              onChange={(event) => patchLevel(index, { text: event.target.value })}
              placeholder={t("drawingSettings.levelTextPlaceholder")}
              className="h-[34px] min-w-0 flex-1 rounded-[5px] border border-terminal-border-strong bg-terminal-raised px-2.5 text-[13px] text-ink-muted outline-hidden focus:border-brand"
            />
            {editable && (
              <button
                type="button"
                aria-label={t("drawingSettings.removeFibLevelAria", { index: index + 1 })}
                title={t("drawingSettings.removeFibLevelAria", { index: index + 1 })}
                disabled={levels.length <= 1}
                onClick={() => removeLevel(index)}
                className="flex h-7 w-6 shrink-0 items-center justify-center rounded-sm text-ink-faint hover:bg-bear/15 hover:text-bear disabled:opacity-30"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/** Style tab body for all 11 Fibonacci drawing tools. */
export function ObjectSettingsFibPanel({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const {
    drawing,
    patch,
    fibLevels,
    patchFibLevel,
    addFibLevel,
    removeFibLevel,
    localizedExtendOpts,
    localizedFibLevelModes,
  } = model;
  const { pop, setPop } = model.ui;
  const layout = resolveFibLayout(drawing.tool);

  const fibHAlignOptions: Array<{ value: FibAlignH; label: string }> = [
    { value: "left", label: t("drawingSettings.align.left") },
    { value: "center", label: t("drawingSettings.align.center") },
    { value: "right", label: t("drawingSettings.align.right") },
  ];
  const fibVAlignOptions: Array<{ value: FibAlignV; label: string }> = [
    { value: "top", label: t("drawingSettings.align.top") },
    { value: "middle", label: t("drawingSettings.align.middle") },
    { value: "bottom", label: t("drawingSettings.align.bottom") },
  ];

  // Fib Spiral in TradingView exposes only the curve line and direction toggle.
  if (layout.isSpiral) {
    return (
      <div className="space-y-1">
        <Row label={t("drawingSettings.line")}>
          <div className="relative">
            <Swatch
              color={drawing.fibTrendLineColor ?? drawing.color}
              onClick={() => setPop(pop === "fib-spiral-color" ? null : "fib-spiral-color")}
            />
            {pop === "fib-spiral-color" && (
              <ColorPopover
                value={drawing.fibTrendLineColor ?? drawing.color}
                onPick={(color) => color && patch({ color, fibTrendLineColor: color })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
          <LineWidget
            color={drawing.fibTrendLineColor ?? drawing.color}
            width={drawing.fibLevelLineWidth ?? drawing.lineWidth ?? 2}
            style={drawing.fibLevelLineStyle ?? drawing.lineStyle ?? "solid"}
            open={pop === "fib-spiral-line"}
            onToggle={() => setPop(pop === "fib-spiral-line" ? null : "fib-spiral-line")}
            onWidth={(lineWidth) => patch({ lineWidth, fibLevelLineWidth: lineWidth })}
            onStyle={(lineStyle) => patch({ lineStyle, fibLevelLineStyle: lineStyle })}
            onClose={() => setPop(null)}
          />
        </Row>
        <Row label={t("drawingSettings.counterclockwise")}>
          <CheckBox
            checked={!!drawing.fibReverse}
            onChange={(fibReverse) => patch({ fibReverse })}
          />
        </Row>
      </div>
    );
  }

  const defaultBgOn = layout.isTimeZone ? false : true;
  const backgroundChecked = drawing.fibBackground ?? defaultBgOn;
  const labelsHDefault = layout.isTimeZone || layout.isTrendFibTime ? "right" : "left";
  const labelsVDefault = layout.isTimeZone || layout.isTrendFibTime ? "bottom" : "middle";

  return (
    <div className="space-y-1">
      {layout.showTrendLine && (
        <div className="flex items-center gap-3 py-[7px]">
          <CheckBox
            checked={drawing.fibTrendLine !== false}
            onChange={(fibTrendLine) => patch({ fibTrendLine })}
          />
          <span className="w-[88px] shrink-0 text-[14px] font-medium text-ink-muted">
            {layout.isPitchfan ? t("drawingSettings.medianLine") : t("drawingSettings.trendLine")}
          </span>
          <div className="relative">
            <Swatch
              color={drawing.fibTrendLineColor ?? drawing.color}
              onClick={() => setPop(pop === "fib-trend-color" ? null : "fib-trend-color")}
            />
            {pop === "fib-trend-color" && (
              <ColorPopover
                value={drawing.fibTrendLineColor ?? drawing.color}
                onPick={(color) => color && patch({ fibTrendLineColor: color })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
          <LineWidget
            color={drawing.fibTrendLineColor ?? drawing.color}
            width={drawing.fibTrendLineWidth ?? drawing.lineWidth ?? 1}
            style={drawing.fibTrendLineStyle ?? (layout.isPitchfan ? "solid" : "dashed")}
            open={pop === "fib-trend-line"}
            onToggle={() => setPop(pop === "fib-trend-line" ? null : "fib-trend-line")}
            onWidth={(fibTrendLineWidth) => patch({ fibTrendLineWidth })}
            onStyle={(fibTrendLineStyle) => patch({ fibTrendLineStyle })}
            onClose={() => setPop(null)}
          />
        </div>
      )}

      {layout.showLevelsLine && (
        <Row label={t("drawingSettings.levelsLine")}>
          <LineWidget
            color={drawing.fibLevelLineColor ?? drawing.color}
            width={drawing.fibLevelLineWidth ?? drawing.lineWidth ?? 1}
            style={drawing.fibLevelLineStyle ?? drawing.lineStyle ?? "solid"}
            open={pop === "fib-level-line"}
            onToggle={() => setPop(pop === "fib-level-line" ? null : "fib-level-line")}
            onWidth={(fibLevelLineWidth) => patch({ fibLevelLineWidth })}
            onStyle={(fibLevelLineStyle) => patch({ fibLevelLineStyle })}
            onClose={() => setPop(null)}
          />
        </Row>
      )}

      {layout.showExtend && (
        <Row label={t("drawingSettings.extend")}>
          <Select
            value={drawing.extend ?? "none"}
            options={localizedExtendOpts}
            onChange={(extend) => patch({ extend })}
          />
        </Row>
      )}

      <FibLevelsList
        levels={fibLevels}
        editable={layout.editableLevels}
        pop={pop}
        setPop={setPop}
        patchLevel={patchFibLevel}
        addLevel={addFibLevel}
        removeLevel={removeFibLevel}
      />

      {layout.isSpeedFan && (
        <div className="space-y-1">
          <Row label={t("drawingSettings.leftLabels")}>
            <CheckBox
              checked={drawing.fibShowPrices !== false}
              onChange={(fibShowPrices) => patch({ fibShowPrices })}
            />
          </Row>
          <Row label={t("drawingSettings.rightLabels")}>
            <CheckBox
              checked={drawing.fibShowLevels !== false}
              onChange={(fibShowLevels) => patch({ fibShowLevels })}
            />
          </Row>
        </div>
      )}

      <div className="mt-4 h-px bg-terminal-border" />

      <Row label={t("drawingSettings.useOneColor")}>
        <CheckBox
          checked={!!drawing.fibUseOneColor}
          onChange={(fibUseOneColor) => patch({ fibUseOneColor })}
        />
        <div className="relative">
          <Swatch
            color={drawing.fibLevelLineColor ?? drawing.color}
            onClick={() => setPop(pop === "fib-one-color" ? null : "fib-one-color")}
          />
          {pop === "fib-one-color" && (
            <ColorPopover
              value={drawing.fibLevelLineColor ?? drawing.color}
              onPick={(color) => color && patch({ fibUseOneColor: true, fibLevelLineColor: color })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
      </Row>

      <div className="flex items-center gap-3 py-[7px]">
        <CheckBox
          checked={backgroundChecked}
          onChange={(fibBackground) => patch({ fibBackground })}
        />
        <span className="w-[88px] shrink-0 text-[14px] font-medium text-ink-muted">
          {t("drawingSettings.background")}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round((drawing.opacity ?? 0.2) * 100)}
          onChange={(event) => patch({ opacity: Number(event.target.value) / 100 })}
          className="w-[150px] accent-brand"
        />
      </div>

      {layout.isSpeedFan && (
        <Row label={t("drawingSettings.fibGrid")}>
          <CheckBox
            checked={drawing.fibGrid !== false}
            onChange={(fibGrid) => patch({ fibGrid })}
          />
        </Row>
      )}

      {layout.showReverse && (
        <Row label={t("drawingSettings.reverse")}>
          <CheckBox
            checked={!!drawing.fibReverse}
            onChange={(fibReverse) => patch({ fibReverse })}
          />
        </Row>
      )}

      {layout.showPrices && (
        <Row label={t("drawingSettings.prices")}>
          <CheckBox
            checked={drawing.fibShowPrices !== false}
            onChange={(fibShowPrices) => patch({ fibShowPrices })}
          />
        </Row>
      )}

      {layout.showLevelsToggle && (
        <Row label={layout.isWedge ? t("drawingSettings.level") : t("drawingSettings.levels")}>
          <CheckBox
            checked={drawing.fibShowLevels !== false}
            onChange={(fibShowLevels) => patch({ fibShowLevels })}
          />
          {layout.showLevelsFormatSelect && (
            <Select
              value={drawing.fibLevelsFormat ?? "values"}
              options={localizedFibLevelModes}
              onChange={(fibLevelsFormat) => patch({ fibLevelsFormat })}
            />
          )}
        </Row>
      )}

      {layout.isCircles && (
        <Row label={t("drawingSettings.coeffsAsPercents")}>
          <CheckBox
            checked={drawing.fibLevelsFormat === "percent"}
            onChange={(checked) => patch({ fibLevelsFormat: checked ? "percent" : "values" })}
          />
        </Row>
      )}

      {layout.isSpeedArcs && (
        <Row label={t("drawingSettings.fullCircles")}>
          <CheckBox
            checked={!!drawing.fibFullCircles}
            onChange={(fibFullCircles) => patch({ fibFullCircles })}
          />
        </Row>
      )}

      {layout.showAlignLabels && (
        <Row label={t("drawingSettings.labels")}>
          <Select
            value={drawing.fibLabelsHAlign ?? labelsHDefault}
            options={fibHAlignOptions}
            onChange={(fibLabelsHAlign) => patch({ fibLabelsHAlign })}
          />
          <Select
            value={drawing.fibLabelsVAlign ?? labelsVDefault}
            options={fibVAlignOptions}
            onChange={(fibLabelsVAlign) => patch({ fibLabelsVAlign })}
          />
        </Row>
      )}

      {layout.showTextAlign && (
        <Row label={t("drawingSettings.tab.text")}>
          <CheckBox
            checked={drawing.fibShowText !== false}
            onChange={(fibShowText) => patch({ fibShowText })}
          />
          <Select
            value={drawing.fibTextHAlign ?? "center"}
            options={fibHAlignOptions}
            onChange={(fibTextHAlign) => patch({ fibTextHAlign })}
          />
          <Select
            value={drawing.fibTextVAlign ?? "middle"}
            options={fibVAlignOptions}
            onChange={(fibTextVAlign) => patch({ fibTextVAlign })}
          />
        </Row>
      )}

      {layout.showFontSize && (
        <Row label={t("drawingSettings.fontSize")}>
          <Select
            value={drawing.fontSize ?? 12}
            options={FONT_SIZES.map((size) => ({ value: size, label: String(size) }))}
            onChange={(fontSize) => patch({ fontSize })}
          />
        </Row>
      )}

      {layout.showLogScale && (
        <Row label={t("drawingSettings.fibLogScale")}>
          <CheckBox
            checked={!!drawing.fibLogScale}
            onChange={(fibLogScale) => patch({ fibLogScale })}
          />
        </Row>
      )}
    </div>
  );
}
