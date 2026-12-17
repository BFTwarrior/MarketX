"use client";

import { useI18n } from "@/hooks/useI18n";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { CheckBox, NumberField, Row, SectionTitle, Select } from "./drawingSettingsControls";
import { ColorPopover, LineWidget, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { ObjectSettingsPitchforkPanel } from "./ObjectSettingsPitchforkPanel";
import { isPitchforkTool } from "./drawing/tools/pitchforkVariants";

export function ObjectSettingsChannelStyleSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, isChannel, channelLevels, localizedExtendOpts, patch, patchChannelLevel } = model;
  const { pop, setPop } = model.ui;
  if (!isChannel) return null;
  return (
    <div className="mt-4 space-y-3 border-t border-terminal-border pt-4">
      {isPitchforkTool(drawing.tool) ? (
        <ObjectSettingsPitchforkPanel model={model} />
      ) : (
        <>
          <Row label={t("drawingSettings.extend")}><Select value={drawing.extend ?? "none"} options={localizedExtendOpts} onChange={(extend) => patch({ extend })} /></Row>
          <Row label={t("drawingSettings.background")}>
            <CheckBox checked={drawing.channelBackground !== false} onChange={(channelBackground) => patch({ channelBackground })} />
            {drawing.tool === "channel" && (
              <input
                aria-label={t("drawingSettings.backgroundOpacity")}
                type="range"
                min={0}
                max={100}
                value={Math.round((drawing.opacity ?? 0.12) * 100)}
                onChange={(e) => patch({ opacity: Number(e.target.value) / 100 })}
                className="w-[150px] accent-brand"
              />
            )}
          </Row>
          <SectionTitle>{t("drawingSettings.levels")}</SectionTitle>
          {channelLevels.map((level, index) => (
            <div key={`${index}-${level.value}`} className="flex items-center gap-2">
              <CheckBox checked={level.enabled} onChange={(enabled) => patchChannelLevel(index, { enabled })} />
              <NumberField value={level.value} onCommit={(value) => patchChannelLevel(index, { value })} className="h-[34px] flex-1" />
              {drawing.tool === "channel" && (
                <div className="relative">
                  <Swatch
                    color={level.color ?? drawing.color}
                    onClick={() =>
                      setPop(pop === `channel-level-${index}` ? null : `channel-level-${index}`)
                    }
                  />
                  {pop === `channel-level-${index}` && (
                    <ColorPopover
                      value={level.color ?? drawing.color}
                      onPick={(color) => color && patchChannelLevel(index, { color })}
                      onClose={() => setPop(null)}
                    />
                  )}
                </div>
              )}
              <button aria-label={t("drawingSettings.removeChannelLevel", { index: index + 1 })} onClick={() => patch({ channelLevels: channelLevels.filter((_, itemIndex) => itemIndex !== index) })} className="rounded-sm px-2 py-1 text-xs text-ink-faint hover:bg-terminal-hover hover:text-bear">{t("drawingSettings.remove")}</button>
            </div>
          ))}
          <button onClick={() => patch({ channelLevels: [...channelLevels, { value: 0.25, enabled: true }] })} className="rounded-sm border border-terminal-border-strong px-2.5 py-1.5 text-xs text-ink-muted hover:bg-terminal-hover">{t("drawingSettings.addLevel")}</button>
        </>
      )}
    </div>
  );
}
