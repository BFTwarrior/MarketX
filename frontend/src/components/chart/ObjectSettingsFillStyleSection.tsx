"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, Row, Select } from "./drawingSettingsControls";
import { ColorPopover, Swatch } from "./drawing/settings/DrawingSettingsFields";

export function ObjectSettingsFillStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, isChannel, settings, localizedExtendOpts, patch } = model;
  const { pop, setPop } = model.ui;
  if (isChannel || !settings.hasFeature("fill")) return null;
  return (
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
  );
}
