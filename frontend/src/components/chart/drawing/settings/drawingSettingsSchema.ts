import type { Drawing } from "../../../../types/drawing";
import { resolveGannConfig } from "../../../../types/gann";
import { resolveVolumeProfileConfig } from "../../../../types/volumeProfile";
import { normalizedAnchorRadiusFields } from "../persistence/drawingCodec";
import { getDrawingToolManifestEntry, type DrawingSettingsFeature, type DrawingTool } from "../../../../types/drawingToolManifest";

export type DrawingSettingsTab = "inputs" | "style" | "text" | "coordinates" | "visibility";
export function toggleDrawingExtend(
  current: Drawing["extend"],
  side: "left" | "right",
): NonNullable<Drawing["extend"]> {
  const extend = current ?? "none";
  const extendsLeft = extend === "left" || extend === "both";
  const extendsRight = extend === "right" || extend === "both";
  if (side === "left") {
    return extendsLeft ? (extendsRight ? "right" : "none") : (extendsRight ? "both" : "left");
  }
  return extendsRight ? (extendsLeft ? "left" : "none") : (extendsLeft ? "both" : "right");
}

export type DrawingSettingsSectionId =
  | "line" | "fill" | "text" | "middle-line" | "fib-levels" | "stats"
  | "trendline-parity" | "drawing-anchor-size" | "price-label" | "time-label" | "channel-levels"
  | "gann" | "regression-inputs" | "regression-style"
  | "anchored-vwap-inputs"
  | "volume-profile-inputs" | "volume-profile-extend-right" | "volume-profile-style"
  | "bars-pattern-style"
  | "ghost-feed-inputs"
  | "ghost-feed-style"
  | "position-forecast-style"
  | "range-stats"
  | "range-extend"
  | "coordinates" | "visibility";

export interface DrawingSettingsFieldDescriptor {
  key: keyof Drawing;
  section: DrawingSettingsSectionId;
  template: boolean;
}

export interface DrawingSettingsSectionDescriptor {
  id: DrawingSettingsSectionId;
  tab: DrawingSettingsTab;
  fields: readonly DrawingSettingsFieldDescriptor[];
}

export interface DrawingSettingsSchema {
  tool: DrawingTool;
  title: string;
  profile: ReturnType<typeof getDrawingToolManifestEntry>["settingsProfile"];
  templateFamily: ReturnType<typeof getDrawingToolManifestEntry>["styleFamily"];
  gannFamily?: ReturnType<typeof getDrawingToolManifestEntry>["gannFamily"];
  positionSide?: "long" | "short";
  coordinateLabels?: readonly string[];
  coordinatePriceEditable: boolean;
  features: readonly DrawingSettingsFeature[];
  tabs: readonly DrawingSettingsTab[];
  sections: readonly DrawingSettingsSectionDescriptor[];
  templateKeys: readonly (keyof Drawing)[];
  hasField: (key: keyof Drawing) => boolean;
  hasFeature: (feature: DrawingSettingsFeature) => boolean;
}

const SECTION_FIELDS: Record<DrawingSettingsSectionId, readonly (keyof Drawing)[]> = {
  line: ["color", "lineWidth", "lineStyle", "extend"],
  fill: ["fillColor", "opacity"],
  text: ["text", "fontSize", "bold", "italic", "textColor", "textBackground", "textBackgroundColor", "textBorder", "textBorderColor", "textWrap", "textHAlign", "textVAlign"],
  "middle-line": ["showMiddleLine", "middleLineColor", "middleLineStyle"],
  "fib-levels": ["fibTrendLine", "fibTrendLineColor", "fibTrendLineWidth", "fibTrendLineStyle", "fibLevelsLine", "fibLevelLineColor", "fibLevelLineWidth", "fibLevelLineStyle", "fibLevels", "fibUseOneColor", "fibBackground", "fibReverse", "fibShowPrices", "fibShowLevels", "fibLevelsFormat", "fibLabelsHAlign", "fibLabelsVAlign", "fibShowText", "fibTextHAlign", "fibTextVAlign", "fibLogScale", "fibFullCircles", "fibGrid"],
  stats: ["accountSize", "accountCurrency", "lotSize", "riskValue", "riskUnit", "leverage", "qtyPrecision", "positionStats", "compactStats", "alwaysShowStats", "stop", "target"],
  "trendline-parity": [
    "showMidpoint",
    "showPriceLabels",
    "lineStats",
    "lineStatsPosition",
    "alwaysShowLineStats",
  ],
  "drawing-anchor-size": ["endpointRadius", "midpointRadius"],
  "price-label": ["showPriceLabels"],
  "time-label": ["showTimeLabel"],
  "channel-levels": ["channelLevels", "channelBackground"],
  gann: ["gann"],
  "regression-inputs": [
    "regressionUpperDeviation",
    "regressionLowerDeviation",
    "regressionUseUpperDeviation",
    "regressionUseLowerDeviation",
    "regressionSource",
  ],
  "regression-style": [
    "regressionShowBaseLine",
    "regressionShowUpperLine",
    "regressionShowLowerLine",
    "regressionExtendLines",
    "regressionShowPearsonR",
  ],
  "anchored-vwap-inputs": [
    "anchoredVwapSource",
    "anchoredVwapCalculateBands",
    "anchoredVwapBandMultiplier",
  ],
  "volume-profile-inputs": [
    "volumeProfileRowsLayout",
    "volumeProfileRows",
    "volumeProfileValueAreaPercent",
    "volumeProfileWidthPercent",
    "volumeProfilePlacement",
    "volumeProfileVolumeMode",
  ],
  "volume-profile-extend-right": ["volumeProfileExtendRight"],
  "volume-profile-style": [
    "volumeProfileShowHistogram",
    "volumeProfileShowPointOfControl",
    "volumeProfileShowValueAreaHigh",
    "volumeProfileShowValueAreaLow",
  ],
  "bars-pattern-style": [
    "color",
    "opacity",
    "barsPatternMirrored",
    "barsPatternFlipped",
    "barsPatternMode",
  ],
  "ghost-feed-inputs": ["ghostFeedAverageHL", "ghostFeedVariance"],
  "ghost-feed-style": ["ghostFeedUpColor", "ghostFeedDownColor", "ghostFeedBorderUpColor", "ghostFeedBorderDownColor", "ghostFeedWickColor", "ghostFeedDrawBorder", "ghostFeedDrawWick", "ghostFeedTransparency"],
  "position-forecast-style": [
    "color", "lineWidth", "opacity",
    "forecastSourceTextColor", "forecastSourceBackgroundColor", "forecastSourceBorderColor",
    "forecastTargetTextColor", "forecastTargetBackgroundColor", "forecastTargetBorderColor",
    "forecastSuccessTextColor", "forecastFailureTextColor",
    "forecastSuccessBackgroundColor", "forecastFailureBackgroundColor",
    "forecastTransparency",
  ],
  "range-stats": [
    "lineStats", "showStats", "statsLabelTextColor", "statsLabelOpacity", "statsLabelFontSize",
    "statsLabelBackground", "statsLabelBackgroundColor", "statsLabelBackgroundOpacity",
  ],
  "range-extend": ["extend"],
  coordinates: ["points"],
  visibility: ["visible", "intervalVisibility"],
};

const SECTION_TABS: Record<DrawingSettingsSectionId, DrawingSettingsTab> = {
  line: "style", fill: "style", text: "text", "middle-line": "style",
  "fib-levels": "style", stats: "inputs", "trendline-parity": "style", "drawing-anchor-size": "style",
  "price-label": "style", "time-label": "style", "channel-levels": "style",
  gann: "style",
  "regression-inputs": "inputs", "regression-style": "style",
  "anchored-vwap-inputs": "inputs",
  "volume-profile-inputs": "inputs", "volume-profile-extend-right": "inputs", "volume-profile-style": "style",
  "bars-pattern-style": "style",
  "ghost-feed-inputs": "inputs",
  "ghost-feed-style": "style",
  "position-forecast-style": "style",
  "range-stats": "style",
  "range-extend": "style",
  coordinates: "coordinates", visibility: "visibility",
};

const NON_TEMPLATE_KEYS = new Set<keyof Drawing>([
  "text", "points", "visible", "intervalVisibility", "accountSize", "accountCurrency", "lotSize",
  "riskValue", "riskUnit", "leverage", "qtyPrecision", "positionStats",
  "compactStats", "alwaysShowStats", "stop", "target",
  "anchoredVwapSource", "anchoredVwapCalculateBands", "anchoredVwapBandMultiplier",
  "ghostFeedAverageHL", "ghostFeedVariance",
]);

export function getDrawingSettingsSchema(tool: DrawingTool): DrawingSettingsSchema {
  const definition = getDrawingToolManifestEntry(tool);
  const sectionIds = definition.settingsFeatures.filter(
    (feature): feature is DrawingSettingsSectionId => feature !== "templates",
  );
    const sections = sectionIds.map((id) => ({
    id,
    tab: SECTION_TABS[id],
      fields: SECTION_FIELDS[id]
        .filter((key) => !(
          id === "line" && key === "extend" &&
            ["priceRange", "dateRange", "datePriceRange", "sector"].includes(tool)
          || id === "line" && key === "lineStyle" && tool === "sector"
        ))
        .map((key) => ({
      key,
      section: id,
      template: !NON_TEMPLATE_KEYS.has(key),
        })),
  }));
  const tabs = (["inputs", "style", "text", "coordinates", "visibility"] as const).filter(
    (tab) =>
      (tab !== "coordinates" || definition.settingsProfile !== "position") &&
      sections.some((section) => section.tab === tab),
  );
  const templateKeys = sections.flatMap((section) =>
    section.fields.filter((field) => field.template).map((field) => field.key),
  );
  const keySet = new Set(sections.flatMap((section) => section.fields.map((field) => field.key)));
  const featureSet = new Set(definition.settingsFeatures);
  return {
    tool,
    title: definition.displayName,
    profile: definition.settingsProfile,
    templateFamily: definition.styleFamily,
    gannFamily: definition.gannFamily,
    positionSide: definition.positionSide,
    coordinateLabels: definition.coordinateLabels,
    coordinatePriceEditable: definition.coordinatePriceEditable,
    features: definition.settingsFeatures,
    tabs,
    sections,
    templateKeys: [...new Set(templateKeys)],
    hasField: (key) => keySet.has(key),
    hasFeature: (feature) => featureSet.has(feature),
  };
}

export function pickDrawingTemplateStyle(drawing: Drawing): Partial<Drawing> {
  const style: Partial<Drawing> = {};
  for (const key of getDrawingSettingsSchema(drawing.tool).templateKeys) {
    const value = drawing[key];
    if (value !== undefined) (style as Record<string, unknown>)[key] = structuredClone(value);
  }
  return style;
}

export function applyDrawingTemplateStyle(
  tool: DrawingTool,
  template: Partial<Drawing>,
): Partial<Drawing> {
  const patch: Partial<Drawing> = {};
  const schema = getDrawingSettingsSchema(tool);
  for (const key of schema.templateKeys) {
    const value = template[key];
    if (value !== undefined) (patch as Record<string, unknown>)[key] = structuredClone(value);
  }
  if (schema.gannFamily && patch.gann !== undefined) {
    patch.gann = resolveGannConfig(patch.gann, schema.gannFamily);
  }
  if (schema.hasFeature("volume-profile-inputs")) {
    const normalized = resolveVolumeProfileConfig(patch);
    for (const key of schema.templateKeys) {
      if (!String(key).startsWith("volumeProfile") || patch[key] === undefined) continue;
      (patch as Record<string, unknown>)[key] = normalized[key as keyof typeof normalized];
    }
  }
  // Templates are untrusted payloads: anchor radii are clamped/dropped on the
  // way in so the settings UI never sees an out-of-range select value.
  normalizedAnchorRadiusFields(patch);
  return patch;
}
