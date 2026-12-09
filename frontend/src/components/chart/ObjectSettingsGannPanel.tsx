"use client";

import { useI18n } from "@/hooks/useI18n";
import { TF_SECONDS } from "@/types/market";
import {
  DEFAULT_GANN_BOX_CONFIG,
  DEFAULT_GANN_SQUARE_CONFIG,
} from "@/types/gann";
import { resolveCandleBarIntervalSeconds } from "./drawing/coordinates/drawingCoordinates";
import { setGannScaleLock } from "./drawing/tools/plugins/gannGeometry";
import {
  CheckBox,
  NumberField,
  Row,
  SectionTitle,
  Select,
} from "./drawingSettingsControls";
import {
  ColorPopover,
  LineWidget,
  Swatch,
} from "./drawing/settings/DrawingSettingsFields";
import { GannGridLevelEditor } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

/** Scale and preset controls for Gann grid tools (Square, Fixed Square, Box). */
function GannScaleControls({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, gann, candles, timeframe, patch, patchGann } = model;
  if (!gann) return null;

  return (
    <>
      <SectionTitle>{t("drawingSettings.gannScale")}</SectionTitle>
      <Row label={t("drawingSettings.priceBarRatio")}>
        <NumberField
          value={gann.priceBarRatio}
          onCommit={(value) => patchGann({
            priceBarRatio: Math.max(Number.EPSILON, Math.abs(value)),
            preset: "custom",
          })}
        />
      </Row>
      <Row label={t("drawingSettings.lockRatio")}>
        <CheckBox
          checked={gann.scaleLock}
          onChange={(scaleLock) => patch({
            gann: setGannScaleLock(gann, drawing.points, scaleLock, {
              candles,
              barIntervalSeconds: resolveCandleBarIntervalSeconds(
                candles,
                TF_SECONDS[timeframe as keyof typeof TF_SECONDS],
                60,
              ),
            }),
          })}
        />
      </Row>
      <Row label={t("drawingSettings.preset")}>
        <Select
          value={gann.preset}
          options={[
            { value: "eighths" as const, label: t("drawingSettings.presetClassicLevels") },
            { value: "custom" as const, label: t("drawingSettings.presetCustom") },
          ]}
          onChange={(preset) => {
            if (preset === "eighths" && gann.family === "square") {
              patchGann({
                preset,
                priceLevels: structuredClone(DEFAULT_GANN_SQUARE_CONFIG.priceLevels),
                timeLevels: structuredClone(DEFAULT_GANN_SQUARE_CONFIG.timeLevels),
              });
            } else if (preset === "eighths" && gann.family === "box") {
              patchGann({
                preset,
                priceLevels: structuredClone(DEFAULT_GANN_BOX_CONFIG.priceLevels),
                timeLevels: structuredClone(DEFAULT_GANN_BOX_CONFIG.timeLevels),
              });
            } else {
              patchGann({ preset });
            }
          }}
        />
      </Row>
    </>
  );
}

/** Fan angle rows for Gann Fan. */
function GannFanAnglesSection({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, gann, gannRatios, patch, patchGann, patchGannRatio } = model;
  const { pop, setPop } = model.ui;
  if (!gann || gann.family !== "fan") return null;

  return (
    <>
      <div className="flex items-center gap-3 py-[7px]">
        <CheckBox
          checked={gann.background}
          onChange={(background) => patchGann({ background })}
        />
        <span className="w-[88px] shrink-0 text-[14px] font-medium text-ink-muted">
          {t("drawingSettings.background")}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round((drawing.opacity ?? 0.2) * 100)}
          onChange={(event) => patch({ opacity: Number(event.target.value) / 100 })}
          className="w-[150px] accent-brand"
        />
      </div>
      <Row label={t("drawingSettings.labels")}>
        <CheckBox
          checked={gann.labels}
          onChange={(labels) => patchGann({ labels })}
        />
      </Row>
      <SectionTitle>{t("drawingSettings.gannAngles")}</SectionTitle>
      <div className="space-y-1">
        {gannRatios.map((ratio, index) => (
          <div key={`${ratio.label}-${index}`} className="flex items-center gap-2 py-1">
            <CheckBox
              checked={ratio.enabled}
              onChange={(enabled) => patchGannRatio(index, { enabled })}
            />
            <span className="w-10 text-xs text-ink-muted">{ratio.label}</span>
            <div className="relative">
              <Swatch
                color={ratio.color ?? drawing.color}
                opacity={ratio.opacity ?? 1}
                onClick={() => setPop(pop === `gann-ratio-${index}` ? null : `gann-ratio-${index}`)}
              />
              {pop === `gann-ratio-${index}` && (
                <ColorPopover
                  value={ratio.color ?? drawing.color}
                  opacity={ratio.opacity ?? 1}
                  onPick={(color) => color && patchGannRatio(index, { color })}
                  onOpacity={(opacity) => patchGannRatio(index, { opacity })}
                  onClose={() => setPop(null)}
                />
              )}
            </div>
            <LineWidget
              color={ratio.color ?? drawing.color}
              width={ratio.lineWidth ?? drawing.lineWidth ?? 1.5}
              style={ratio.lineStyle ?? drawing.lineStyle ?? "solid"}
              open={pop === `gann-ratio-line-${index}`}
              onToggle={() => setPop(pop === `gann-ratio-line-${index}` ? null : `gann-ratio-line-${index}`)}
              onWidth={(lineWidth) => patchGannRatio(index, { lineWidth })}
              onStyle={(lineStyle) => patchGannRatio(index, { lineStyle })}
              onClose={() => setPop(null)}
            />
          </div>
        ))}
      </div>
    </>
  );
}

/** Style tab body for all 4 Gann drawing tools (Box, Square Fixed, Square, Fan). */
export function ObjectSettingsGannPanel({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const {
    drawing,
    gann,
    gannPriceLevels,
    gannTimeLevels,
    patch,
    patchGann,
    patchGannLevels,
  } = model;
  const { pop, setPop } = model.ui;
  if (!gann) return null;

  // TradingView omits scale/ratio fields on Gann Fan and keeps only the 9 angles + shared toggles.
  const showScaleControls = gann.family !== "fan";

  return (
    <div className="space-y-3">
      {showScaleControls && <GannScaleControls model={model} />}

      <Row label={t("drawingSettings.useOneColor")}>
        <CheckBox
          checked={gann.useOneColor}
          onChange={(useOneColor) => patchGann({ useOneColor })}
        />
        <div className="relative">
          <Swatch
            color={drawing.color}
            onClick={() => setPop(pop === "gann-one-color" ? null : "gann-one-color")}
          />
          {pop === "gann-one-color" && (
            <ColorPopover
              value={drawing.color}
              onPick={(color) => color && patch({ color })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
      </Row>

      {gann.family === "fan" && <GannFanAnglesSection model={model} />}

      {gann.family === "square" && (
        <>
          <Row label={t("drawingSettings.background")}>
            <CheckBox checked={gann.background} onChange={(background) => patchGann({ background })} />
          </Row>
          <Row label={t("drawingSettings.levels")}>
            <CheckBox checked={gann.showLevels} onChange={(showLevels) => patchGann({ showLevels })} />
          </Row>
          <Row label={t("drawingSettings.gannFan")}>
            <CheckBox checked={gann.showFan} onChange={(showFan) => patchGann({ showFan })} />
          </Row>
          <Row label={t("drawingSettings.gannArcs")}>
            <CheckBox checked={gann.showArcs} onChange={(showArcs) => patchGann({ showArcs })} />
          </Row>
          <Row label={t("drawingSettings.reverse")}>
            <CheckBox checked={gann.reverse} onChange={(reverse) => patchGann({ reverse })} />
          </Row>
          {drawing.tool === "gannSquare" && (
            <Row label={t("drawingSettings.rangesAndRatio")}>
              <CheckBox checked={gann.showRanges} onChange={(showRanges) => patchGann({ showRanges })} />
            </Row>
          )}
        </>
      )}

      {gann.family === "box" && (
        <>
          <Row label={t("drawingSettings.background")}>
            <CheckBox checked={gann.background} onChange={(background) => patchGann({ background })} />
          </Row>
          <Row label={t("drawingSettings.priceBackground")}>
            <CheckBox checked={gann.priceBackground} onChange={(priceBackground) => patchGann({ priceBackground })} />
          </Row>
          <Row label={t("drawingSettings.timeBackground")}>
            <CheckBox checked={gann.timeBackground} onChange={(timeBackground) => patchGann({ timeBackground })} />
          </Row>
          <Row label={t("drawingSettings.gannAngles")}>
            <CheckBox checked={gann.angles} onChange={(angles) => patchGann({ angles })} />
          </Row>
          <Row label={t("drawingSettings.reverse")}>
            <CheckBox checked={gann.reverse} onChange={(reverse) => patchGann({ reverse })} />
          </Row>
          <SectionTitle>{t("drawingSettings.labels")}</SectionTitle>
          <Row label={t("drawingSettings.align.left")}>
            <CheckBox checked={gann.labelLeft} onChange={(labelLeft) => patchGann({ labelLeft })} />
          </Row>
          <Row label={t("drawingSettings.align.right")}>
            <CheckBox checked={gann.labelRight} onChange={(labelRight) => patchGann({ labelRight })} />
          </Row>
          <Row label={t("drawingSettings.align.top")}>
            <CheckBox checked={gann.labelTop} onChange={(labelTop) => patchGann({ labelTop })} />
          </Row>
          <Row label={t("drawingSettings.align.bottom")}>
            <CheckBox checked={gann.labelBottom} onChange={(labelBottom) => patchGann({ labelBottom })} />
          </Row>
        </>
      )}

      {gann.family !== "fan" && (
        <>
          <SectionTitle>{t("drawingSettings.priceLevels")}</SectionTitle>
          {gannPriceLevels.map((level, index) => (
            <GannGridLevelEditor
              key={`gann-${gann.family}-price-${index}`}
              id={`gann-${gann.family}-price-${index}`}
              level={level}
              fallbackColor={drawing.color}
              fallbackWidth={drawing.lineWidth ?? 1.5}
              fallbackStyle={drawing.lineStyle ?? "solid"}
              openPopover={pop}
              onPopoverChange={setPop}
              onPatch={(next) => patchGannLevels("priceLevels", index, next)}
            />
          ))}
          <SectionTitle>{t("drawingSettings.timeLevels")}</SectionTitle>
          {gannTimeLevels.map((level, index) => (
            <GannGridLevelEditor
              key={`gann-${gann.family}-time-${index}`}
              id={`gann-${gann.family}-time-${index}`}
              level={level}
              fallbackColor={drawing.color}
              fallbackWidth={drawing.lineWidth ?? 1.5}
              fallbackStyle={drawing.lineStyle ?? "solid"}
              openPopover={pop}
              onPopoverChange={setPop}
              onPatch={(next) => patchGannLevels("timeLevels", index, next)}
            />
          ))}
        </>
      )}
    </div>
  );
}
