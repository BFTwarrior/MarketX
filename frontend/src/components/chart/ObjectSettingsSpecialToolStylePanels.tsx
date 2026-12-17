"use client";

import { useI18n } from "@/hooks/useI18n";
import type { Drawing } from "@/types/drawing";
import { CheckBox, Row, Select } from "./drawingSettingsControls";
import { ColorPopover, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { LineWidthMini } from "./drawing/settings/MiniLineControls";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

function ForecastColorField({
  label,
  color,
  open,
  onToggle,
  onChange,
  onClose,
}: {
  label: string;
  color: string;
  open: boolean;
  onToggle: () => void;
  onChange: (color: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="relative flex items-center gap-1.5" aria-label={label}>
      <span className="text-xs text-ink-faint">{label}</span>
      <Swatch color={color} onClick={onToggle} />
      {open && (
        <ColorPopover
          value={color}
          onPick={(next) => next && onChange(next)}
          onClose={onClose}
        />
      )}
    </div>
  );
}

function GhostFeedStyle({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, patch } = model;
  const { pop, setPop } = model.ui;
  type GhostFeedColorKey = "ghostFeedUpColor" | "ghostFeedDownColor" | "ghostFeedBorderUpColor" | "ghostFeedBorderDownColor" | "ghostFeedWickColor";
  const colorRows: Array<{ field: GhostFeedColorKey; label: string; fallback: string }> = [
    { field: "ghostFeedUpColor", label: t("drawingSettings.ghostFeedUpColor"), fallback: "#ACE5DC" },
    { field: "ghostFeedDownColor", label: t("drawingSettings.ghostFeedDownColor"), fallback: "#FAA1A4" },
    { field: "ghostFeedBorderUpColor", label: t("drawingSettings.ghostFeedBorderUpColor"), fallback: "#089981" },
    { field: "ghostFeedBorderDownColor", label: t("drawingSettings.ghostFeedBorderDownColor"), fallback: "#F23645" },
    { field: "ghostFeedWickColor", label: t("drawingSettings.ghostFeedWickColor"), fallback: "#808080" },
  ];
  const colorRow = ({ field, label, fallback }: (typeof colorRows)[number]) => {
    const popoverId = `ghost-feed-${field}`;
    const color = drawing[field] ?? fallback;
    return (
      <Row key={field} label={label}>
        <div className="relative">
          <Swatch color={color} onClick={() => setPop(pop === popoverId ? null : popoverId)} />
          {pop === popoverId && (
            <ColorPopover
              value={color}
              onPick={(next) => next && patch({ [field]: next } as Partial<Drawing>)}
              onClose={() => setPop(null)}
            />
          )}
        </div>
      </Row>
    );
  };
  return (
    <div className="space-y-1" data-ghost-feed-style>
      {colorRows.map(colorRow)}
      <Row label={t("drawingSettings.drawBorder")}>
        <CheckBox checked={drawing.ghostFeedDrawBorder ?? true} onChange={(ghostFeedDrawBorder) => patch({ ghostFeedDrawBorder })} />
      </Row>
      <Row label={t("drawingSettings.drawWick")}>
        <CheckBox checked={drawing.ghostFeedDrawWick ?? true} onChange={(ghostFeedDrawWick) => patch({ ghostFeedDrawWick })} />
      </Row>
      <Row label={t("drawingSettings.transparency")}>
        <div className="flex w-[180px] items-center gap-2">
          <input
            type="range"
            min={0}
            max={100}
            value={drawing.ghostFeedTransparency ?? 50}
            onChange={(event) => patch({ ghostFeedTransparency: Number(event.target.value) })}
            aria-label={t("drawingSettings.transparency")}
            className="min-w-0 flex-1 accent-brand"
          />
          <span className="w-9 text-right text-xs text-ink-muted">{drawing.ghostFeedTransparency ?? 50}%</span>
        </div>
      </Row>
    </div>
  );
}

function BarsPatternStyle({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, patch } = model;
  const { pop, setPop } = model.ui;
  const mode = drawing.barsPatternMode ?? "bars";
  const modeOptions = [
    { value: 0 as const, label: t("drawingSettings.hlBars") },
    { value: 1 as const, label: t("drawingSettings.lineClose") },
    { value: 2 as const, label: t("drawingSettings.ocBars") },
    { value: 3 as const, label: t("drawingSettings.lineOpen") },
    { value: 4 as const, label: t("drawingSettings.lineHigh") },
    { value: 5 as const, label: t("drawingSettings.lineLow") },
    { value: 6 as const, label: t("drawingSettings.lineHL2") },
  ];
  const colorPopover = "bars-pattern-color";

  return (
    <div className="space-y-1" data-bars-pattern-style>
      <Row label={t("drawingSettings.color")}>
        <div className="relative">
          <Swatch
            color={drawing.color}
            opacity={drawing.opacity ?? 1}
            onClick={() => setPop(pop === colorPopover ? null : colorPopover)}
          />
          {pop === colorPopover && (
            <ColorPopover
              value={drawing.color}
              opacity={drawing.opacity ?? 1}
              onPick={(color) => color && patch({ color })}
              onOpacity={(opacity) => patch({ opacity })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
      </Row>
      <Row label={t("drawingSettings.mirrored")}>
        <CheckBox
          checked={drawing.barsPatternMirrored ?? false}
          onChange={(barsPatternMirrored) => patch({ barsPatternMirrored })}
        />
      </Row>
      <Row label={t("drawingSettings.flipped")}>
        <CheckBox
          checked={drawing.barsPatternFlipped ?? false}
          onChange={(barsPatternFlipped) => patch({ barsPatternFlipped })}
        />
      </Row>
      <Row label={t("drawingSettings.mode")}>
        <Select
          value={mode as 0 | 1 | 2 | 3 | 4 | 5 | 6}
          options={modeOptions}
          onChange={(barsPatternMode) => patch({ barsPatternMode })}
        />
      </Row>
    </div>
  );
}

function ForecastStyle({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, patch } = model;
  const { pop, setPop } = model.ui;
  type ForecastColorKey =
    | "forecastSourceTextColor"
    | "forecastSourceBackgroundColor"
    | "forecastSourceBorderColor"
    | "forecastTargetTextColor"
    | "forecastTargetBackgroundColor"
    | "forecastTargetBorderColor"
    | "forecastSuccessTextColor"
    | "forecastFailureTextColor"
    | "forecastSuccessBackgroundColor"
    | "forecastFailureBackgroundColor";
  const colorField = (field: ForecastColorKey, label: string) => {
    const popoverId = `position-forecast-${field}`;
    return (
      <ForecastColorField
        key={field}
        label={label}
        color={drawing[field] ?? "#2962FF"}
        open={pop === popoverId}
        onToggle={() => setPop(pop === popoverId ? null : popoverId)}
        onChange={(color) => patch({ [field]: color } as Partial<Drawing>)}
        onClose={() => setPop(null)}
      />
    );
  };
  const lineColorPopover = "position-forecast-line-color";
  const source = t("drawingSettings.sourceLabel");
  const target = t("drawingSettings.forecastTarget");
  const success = t("drawingSettings.forecastSuccess");
  const failure = t("drawingSettings.forecastFailure");

  return (
    <div className="space-y-1" data-position-forecast-style>
      <Row label={t("drawingSettings.line")}>
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Swatch
              color={drawing.color}
              opacity={drawing.opacity ?? 1}
              onClick={() => setPop(pop === lineColorPopover ? null : lineColorPopover)}
            />
            {pop === lineColorPopover && (
              <ColorPopover
                value={drawing.color}
                opacity={drawing.opacity ?? 1}
                onPick={(color) => color && patch({ color })}
                onOpacity={(opacity) => patch({ opacity })}
                onClose={() => setPop(null)}
              />
            )}
          </div>
          <LineWidthMini
            value={drawing.lineWidth}
            open={pop === "position-forecast-line-width"}
            onToggle={() => setPop(pop === "position-forecast-line-width" ? null : "position-forecast-line-width")}
            onChange={(lineWidth) => patch({ lineWidth })}
            onClose={() => setPop(null)}
          />
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastSourceTargetText")}>
        <div className="flex items-center gap-2">
          {colorField("forecastSourceTextColor", source)}
          {colorField("forecastTargetTextColor", target)}
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastSourceTargetBackground")}>
        <div className="flex items-center gap-2">
          {colorField("forecastSourceBackgroundColor", source)}
          {colorField("forecastTargetBackgroundColor", target)}
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastSourceTargetBorder")}>
        <div className="flex items-center gap-2">
          {colorField("forecastSourceBorderColor", source)}
          {colorField("forecastTargetBorderColor", target)}
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastSuccessFailureText")}>
        <div className="flex items-center gap-2">
          {colorField("forecastSuccessTextColor", success)}
          {colorField("forecastFailureTextColor", failure)}
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastSuccessFailureBackground")}>
        <div className="flex items-center gap-2">
          {colorField("forecastSuccessBackgroundColor", success)}
          {colorField("forecastFailureBackgroundColor", failure)}
        </div>
      </Row>
      <Row label={t("drawingSettings.forecastTransparency")}>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={100}
            value={drawing.forecastTransparency ?? 10}
            onChange={(event) => patch({ forecastTransparency: Number(event.target.value) })}
            aria-label={t("drawingSettings.forecastTransparency")}
            className="w-[110px] accent-brand"
          />
          <span className="w-8 text-right text-xs tabular-nums text-ink-muted">
            {drawing.forecastTransparency ?? 10}%
          </span>
        </div>
      </Row>
    </div>
  );
}

export function ObjectSettingsSpecialToolStylePanels({ model }: { model: ObjectSettingsModel }) {
  if (model.drawing.tool === "ghostFeed") return <GhostFeedStyle model={model} />;
  if (model.drawing.tool === "barsPattern") return <BarsPatternStyle model={model} />;
  if (model.drawing.tool === "forecast") return <ForecastStyle model={model} />;
  return null;
}
