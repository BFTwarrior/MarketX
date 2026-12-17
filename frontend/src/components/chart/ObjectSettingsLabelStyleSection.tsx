"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, Row } from "./drawingSettingsControls";

export function ObjectSettingsLabelStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, hasPriceLabel, hasTimeLabel, patch } = model;
  if (!hasPriceLabel && !hasTimeLabel) return null;
  return (
    <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
      {hasPriceLabel && (
        <Row label={t("drawingSettings.priceLabels")}><CheckBox checked={drawing.showPriceLabels !== false} onChange={(showPriceLabels) => patch({ showPriceLabels })} /></Row>
      )}
      {hasTimeLabel && (
        <Row label={t("drawingSettings.timeLabel")}><CheckBox checked={drawing.showTimeLabel !== false} onChange={(showTimeLabel) => patch({ showTimeLabel })} /></Row>
      )}
    </div>
  );
}
