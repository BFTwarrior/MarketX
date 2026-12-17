"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, Row } from "./drawingSettingsControls";

export function ObjectSettingsRegressionSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { regression, patch } = model;
  return (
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
  );
}
