"use client";

import { useI18n } from "@/hooks/useI18n";
import { CheckBox, NumberField, Row } from "./drawingSettingsControls";
import { Select } from "./drawing/settings/DrawingSettingsFields";
import { REGRESSION_SOURCE_OPTIONS } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

const DEFAULT_BAND_MULTIPLIER = 1;

export function ObjectSettingsAnchoredVwapInputs({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, patch } = model;

  return (
    <div className="space-y-3">
      <Row label={t("drawingSettings.sourceLabel")}>
        <Select
          value={drawing.anchoredVwapSource ?? "hlc3"}
          options={REGRESSION_SOURCE_OPTIONS}
          onChange={(anchoredVwapSource) => patch({ anchoredVwapSource })}
        />
      </Row>
      <Row label={t("drawingSettings.calculateStandardDeviationBands")}>
        <CheckBox
          checked={drawing.anchoredVwapCalculateBands ?? true}
          onChange={(anchoredVwapCalculateBands) => patch({ anchoredVwapCalculateBands })}
        />
      </Row>
      <Row label={t("drawingSettings.bandsMultiplier")}>
        <NumberField
          value={drawing.anchoredVwapBandMultiplier ?? DEFAULT_BAND_MULTIPLIER}
          onCommit={(anchoredVwapBandMultiplier) => patch({
            anchoredVwapBandMultiplier: Math.max(0, anchoredVwapBandMultiplier),
          })}
        />
      </Row>
    </div>
  );
}
