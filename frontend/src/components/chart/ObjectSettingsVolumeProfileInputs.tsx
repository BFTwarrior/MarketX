"use client";

import { useI18n } from "@/hooks/useI18n";
import {
  resolveVolumeProfileConfig,
  type VolumeProfileRowsLayout,
} from "@/types/volumeProfile";
import { CheckBox, NumberField, Row } from "./drawingSettingsControls";
import { Select } from "./drawing/settings/DrawingSettingsFields";
import {
  VOLUME_PROFILE_MODE_OPTIONS,
  VOLUME_PROFILE_PLACEMENT_OPTIONS,
} from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { getDrawingSettingsSchema } from "./drawing/settings/drawingSettingsSchema";

/**
 * Inputs tab for the volume-profile profile: rows, value area, width, placement
 * and volume mode. Each numeric commit re-resolves the config first, so the
 * dialog only ever writes a value the profile itself considers valid.
 *
 * Extracted from `ObjectSettingsDialog.tsx` (its L887-937 block); render only.
 */
export function ObjectSettingsVolumeProfileInputs({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { patch, volumeProfile } = model;
  const rowsLayoutOptions: { value: VolumeProfileRowsLayout; label: string }[] = [
    { value: "number-of-rows", label: t("drawingSettings.numberOfRows") },
    { value: "ticks-per-row", label: t("drawingSettings.ticksPerRow") },
  ];
  const showExtendRight = getDrawingSettingsSchema(model.drawing.tool)
    .hasFeature("volume-profile-extend-right");

  return (
    <div className="space-y-3">
      <Row label={t("drawingSettings.rowsLayout")}>
        <Select
          value={volumeProfile.volumeProfileRowsLayout}
          options={rowsLayoutOptions}
          onChange={(volumeProfileRowsLayout) => patch({ volumeProfileRowsLayout })}
        />
      </Row>
      <Row label={t("drawingSettings.rowSize")}>
        <NumberField
          value={volumeProfile.volumeProfileRows}
          onCommit={(volumeProfileRows) => patch({
            volumeProfileRows: resolveVolumeProfileConfig({
              ...volumeProfile,
              volumeProfileRows,
            }).volumeProfileRows,
          })}
        />
      </Row>
      <Row label="Value Area, %">
        <NumberField
          value={volumeProfile.volumeProfileValueAreaPercent}
          onCommit={(volumeProfileValueAreaPercent) => patch({
            volumeProfileValueAreaPercent: resolveVolumeProfileConfig({
              ...volumeProfile,
              volumeProfileValueAreaPercent,
            }).volumeProfileValueAreaPercent,
          })}
        />
      </Row>
      <Row label="Width, %">
        <NumberField
          value={volumeProfile.volumeProfileWidthPercent}
          onCommit={(volumeProfileWidthPercent) => patch({
            volumeProfileWidthPercent: resolveVolumeProfileConfig({
              ...volumeProfile,
              volumeProfileWidthPercent,
            }).volumeProfileWidthPercent,
          })}
        />
      </Row>
      <Row label="Placement">
        <Select
          value={volumeProfile.volumeProfilePlacement}
          options={VOLUME_PROFILE_PLACEMENT_OPTIONS}
          onChange={(volumeProfilePlacement) => patch({ volumeProfilePlacement })}
        />
      </Row>
      <Row label="Volume">
        <Select
          value={volumeProfile.volumeProfileVolumeMode}
          options={VOLUME_PROFILE_MODE_OPTIONS}
          onChange={(volumeProfileVolumeMode) => patch({ volumeProfileVolumeMode })}
        />
      </Row>
      {showExtendRight && (
        <Row label={t("drawingSettings.extendRightLine")}>
          <CheckBox
            checked={volumeProfile.volumeProfileExtendRight}
            onChange={(volumeProfileExtendRight) => patch({ volumeProfileExtendRight })}
          />
        </Row>
      )}
    </div>
  );
}
