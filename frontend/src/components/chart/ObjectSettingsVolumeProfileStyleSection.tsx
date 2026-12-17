"use client";

import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, Row, SectionTitle } from "./drawingSettingsControls";

export function ObjectSettingsVolumeProfileStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { volumeProfile, patch } = model;
  return (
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
  );
}
