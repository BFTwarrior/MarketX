"use client";

import type { ObjectSettingsModel } from "./useObjectSettingsModel";
import { ObjectSettingsFibPanel } from "./ObjectSettingsFibPanel";
import { ObjectSettingsGannPanel } from "./ObjectSettingsGannPanel";
import { ObjectSettingsSpecialToolStylePanels } from "./ObjectSettingsSpecialToolStylePanels";
import { ObjectSettingsShapeStyleSection } from "./ObjectSettingsShapeStyleSection";
import { ObjectSettingsLineControlsRow } from "./ObjectSettingsLineControlsRow";
import { ObjectSettingsRegressionSection } from "./ObjectSettingsRegressionSection";
import { ObjectSettingsTrendlineStyleSection } from "./ObjectSettingsTrendlineStyleSection";
import { ObjectSettingsRangeStyleSection } from "./ObjectSettingsRangeStyleSection";
import { ObjectSettingsLabelStyleSection } from "./ObjectSettingsLabelStyleSection";
import { ObjectSettingsChannelStyleSection } from "./ObjectSettingsChannelStyleSection";
import { ObjectSettingsFillStyleSection } from "./ObjectSettingsFillStyleSection";
import { ObjectSettingsVolumeProfileStyleSection } from "./ObjectSettingsVolumeProfileStyleSection";

export function ObjectSettingsStylePanel({ model }: { model: ObjectSettingsModel }) {
  const { drawing, isFib, isGann, isShape, isText, isVolumeProfile } = model;
  const isPrimaryTrendline = drawing.tool === "trendline";
  const isMeasurementRange = drawing.tool === "priceRange" || drawing.tool === "dateRange" || drawing.tool === "datePriceRange";
  if (["ghostFeed", "barsPattern", "forecast"].includes(drawing.tool)) {
    return <ObjectSettingsSpecialToolStylePanels model={model} />;
  }
  return (
    <div data-trendline-style-panel={isPrimaryTrendline ? "true" : undefined} className={isPrimaryTrendline ? "space-y-0 [&_.dialog-field-row]:!py-[8px] [&_.dialog-field-row]:!min-h-[34px] [&_.dialog-field-row]:!gap-0 [&_.dialog-field-row>span]:!text-[14px] [&_.dialog-field-row>span]:!text-ink [&_.dialog-field-row>span]:!font-normal [&_.dialog-field-controls>select]:!h-[34px] [&_.dialog-field-controls>select]:!w-[180px] [&_.dialog-field-controls>select]:!rounded-[8px] [&_.dialog-field-controls>select]:!border-[rgb(235,235,235)] dark:[&_.dialog-field-controls>select]:!border-terminal-border-strong [&_.dialog-field-controls>select]:!bg-white dark:[&_.dialog-field-controls>select]:!bg-terminal-bg [&_.dialog-field-controls>select]:!text-ink [&_button[role=checkbox]]:!h-[18px] [&_button[role=checkbox]]:!w-[18px] [&_button[role=checkbox][aria-checked=true]]:!border-[rgb(34,34,34)] [&_button[role=checkbox][aria-checked=true]]:!bg-[rgb(34,34,34)] dark:[&_button[role=checkbox][aria-checked=true]]:!border-brand dark:[&_button[role=checkbox][aria-checked=true]]:!bg-brand" : undefined}>
      {isFib && <ObjectSettingsFibPanel model={model} />}
      {isGann && model.gann && <ObjectSettingsGannPanel model={model} />}
      {!isGann && !isFib && isShape && <ObjectSettingsShapeStyleSection model={model} />}
      {!isGann && !isFib && !isShape && !isText && (
        <>
          <ObjectSettingsLineControlsRow model={model} isPrimaryTrendline={isPrimaryTrendline} />
          {model.isRegression && <ObjectSettingsRegressionSection model={model} />}
          {model.isTrendline && <ObjectSettingsTrendlineStyleSection model={model} isPrimaryTrendline={isPrimaryTrendline} />}
          {isMeasurementRange && <ObjectSettingsRangeStyleSection model={model} />}
          <ObjectSettingsLabelStyleSection model={model} />
          <ObjectSettingsChannelStyleSection model={model} />
          <ObjectSettingsFillStyleSection model={model} />
        </>
      )}
      {isVolumeProfile && <ObjectSettingsVolumeProfileStyleSection model={model} />}
      {!isFib && isText && (
        <p className="py-6 text-center text-xs text-ink-faint">
          Edit text and font on the <b className="text-ink">Text</b> tab.
        </p>
      )}
    </div>
  );
}
