"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { EXTEND_OPTS } from "./objectSettingsModel";
import { CheckBox, Row, Select } from "./drawingSettingsControls";
import { ColorPopover, LineWidget, Swatch } from "./drawing/settings/DrawingSettingsFields";

export function ObjectSettingsShapeStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, isRect, settings, patch } = model;
  const { pop, setPop } = model.ui;
  return (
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
  );
}
