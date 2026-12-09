"use client";

import { CheckBox, Select } from "./drawing/settings/DrawingSettingsFields";
import { NumberField, Row } from "./drawingSettingsControls";
import { useI18n } from "@/hooks/useI18n";
import { REGRESSION_SOURCE_OPTIONS } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import type { TranslationKey } from "@/i18n/localization";

const SOURCE_LABEL_KEYS: Partial<Record<string, TranslationKey>> = {
  open: "drawingSettings.source.open",
  high: "drawingSettings.source.high",
  low: "drawingSettings.source.low",
  close: "drawingSettings.source.close",
};

/**
 * Inputs tab for the regression-trend profile: upper/lower deviation, their
 * enable flags and the source.
 *
 * Extracted from `ObjectSettingsDialog.tsx` (its L844-885 block). Takes the
 * model hook's result as a single prop, following the same rule as the Style
 * panel: render only, every write goes through `model.patch`.
 */
export function ObjectSettingsRegressionInputs({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { patch, regression } = model;
  const sourceOptions = REGRESSION_SOURCE_OPTIONS.map((option) => {
    const key = SOURCE_LABEL_KEYS[option.value];
    return key ? { ...option, label: t(key) } : option;
  });

  return (
    <div className="space-y-3">
      <Row label={t("drawingSettings.upperDeviation")}>
        <NumberField
          value={regression.regressionUpperDeviation}
          onCommit={(regressionUpperDeviation) =>
            patch({ regressionUpperDeviation })
          }
        />
      </Row>
      <Row label={t("drawingSettings.lowerDeviation")}>
        <NumberField
          value={regression.regressionLowerDeviation}
          onCommit={(regressionLowerDeviation) =>
            patch({ regressionLowerDeviation })
          }
        />
      </Row>
      <Row label={t("drawingSettings.useUpperDeviation")}>
        <CheckBox
          checked={regression.regressionUseUpperDeviation}
          onChange={(regressionUseUpperDeviation) =>
            patch({ regressionUseUpperDeviation })
          }
        />
      </Row>
      <Row label={t("drawingSettings.useLowerDeviation")}>
        <CheckBox
          checked={regression.regressionUseLowerDeviation}
          onChange={(regressionUseLowerDeviation) =>
            patch({ regressionUseLowerDeviation })
          }
        />
      </Row>
      <Row label={t("drawingSettings.sourceLabel")}>
        <Select
          value={regression.regressionSource}
          options={sourceOptions}
          onChange={(regressionSource) => patch({ regressionSource })}
        />
      </Row>
    </div>
  );
}
