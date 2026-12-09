"use client";

import { useI18n } from "@/hooks/useI18n";
import { CheckBox, NumberField, Row, Select } from "./drawingSettingsControls";
import { ColorPopover, Swatch } from "./drawing/settings/DrawingSettingsFields";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import {
  PITCHFORK_VARIANT_OPTIONS,
  isPitchforkTool,
  type PitchforkVariantTool,
} from "./drawing/tools/pitchforkVariants";

/**
 * TradingView-aligned Style panel for the 4 pitchfork variants:
 * Extend lines checkbox, Median line color, 9 ratio levels, Use one color,
 * Background fill/opacity, and live Style variant selector.
 */
export function ObjectSettingsPitchforkPanel({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, ui, patch, channelLevels, patchChannelLevel } = model;
  const { pop, setPop } = ui;
  const extended = drawing.extend === "left" || drawing.extend === "both";
  const currentVariant: PitchforkVariantTool = isPitchforkTool(drawing.tool)
    ? drawing.tool
    : "pitchfork";

  return (
    <>
      <Row label={t("drawingSettings.extendLines")}>
        <CheckBox
          checked={extended}
          onChange={(checked) => patch({ extend: checked ? "left" : "none" })}
        />
      </Row>
      <Row label={t("drawingSettings.medianLine")}>
        <div className="relative">
          <Swatch
            color={drawing.medianColor ?? drawing.color}
            onClick={() => setPop(pop === "pitchfork-median" ? null : "pitchfork-median")}
          />
          {pop === "pitchfork-median" && (
            <ColorPopover
              value={drawing.medianColor ?? drawing.color}
              onPick={(c) => c && patch({ medianColor: c })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
      </Row>
      <div className="mt-1 space-y-2 border-t border-terminal-border pt-2">
        {channelLevels.map((level, index) => (
          <div key={`${level.value}-${index}`} className="flex items-center gap-2">
            <CheckBox
              checked={level.enabled}
              onChange={(enabled) => patchChannelLevel(index, { enabled })}
            />
            <NumberField
              value={level.value}
              onCommit={(value) => patchChannelLevel(index, { value })}
              className="h-[34px] flex-1"
            />
            <div className="relative">
              <Swatch
                color={level.color || drawing.color}
                onClick={() =>
                  setPop(pop === `channel-level-${index}` ? null : `channel-level-${index}`)
                }
              />
              {pop === `channel-level-${index}` && (
                <ColorPopover
                  value={level.color || drawing.color}
                  onPick={(c) => c && patchChannelLevel(index, { color: c })}
                  onClose={() => setPop(null)}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      <Row label={t("drawingSettings.useOneColor")}>
        <div className="flex items-center gap-2">
          <CheckBox
            checked={drawing.fibUseOneColor === true}
            onChange={(fibUseOneColor) => patch({ fibUseOneColor })}
          />
          <div className="relative">
            <Swatch
              color={drawing.color}
              onClick={() => setPop(pop === "pitchfork-one-color" ? null : "pitchfork-one-color")}
            />
            {pop === "pitchfork-one-color" && (
              <ColorPopover
                value={drawing.color}
                onPick={(c) => c && patch({ color: c, fibUseOneColor: true })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </div>
      </Row>
      <Row label={t("drawingSettings.background")}>
        <div className="flex items-center gap-2">
          <CheckBox
            checked={drawing.channelBackground !== false}
            onChange={(channelBackground) => patch({ channelBackground })}
          />
          <div className="relative">
            <Swatch
              color={drawing.fillColor || drawing.color}
              opacity={drawing.opacity ?? 0.2}
              onClick={() => setPop(pop === "fill" ? null : "fill")}
            />
            {pop === "fill" && (
              <ColorPopover
                value={drawing.fillColor}
                opacity={drawing.opacity ?? 0.2}
                allowNone
                onPick={(c) => patch({ fillColor: c ?? "transparent" })}
                onOpacity={(opacity) => patch({ opacity })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </div>
      </Row>
      <Row label={t("drawingSettings.pitchforkStyle")}>
        <Select
          value={currentVariant}
          options={PITCHFORK_VARIANT_OPTIONS.map((option) => ({
            value: option.tool,
            label: t(option.labelKey),
          }))}
          onChange={(tool) => patch({ tool })}
        />
      </Row>
    </>
  );
}
