import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Drawing } from "../../src/types/drawing";
import { applyDrawingTemplateStyle, getDrawingSettingsSchema, pickDrawingTemplateStyle, toggleDrawingExtend } from "../../src/components/chart/drawing/settings/drawingSettingsSchema";
import { buildDrawingSettingsCommit, buildDrawingSettingsRevert } from "../../src/components/chart/drawing/settings/drawingSettingsTransaction";

test("measurement extension checkbox toggles each side across all four combined states", () => {
  const transitions = [
    ["none", "left", "left"],
    ["none", "right", "right"],
    ["left", "left", "none"],
    ["left", "right", "both"],
    ["right", "left", "both"],
    ["right", "right", "none"],
    ["both", "left", "right"],
    ["both", "right", "left"],
  ] as const;
  for (const [current, side, expected] of transitions) {
    assert.equal(toggleDrawingExtend(current, side), expected, `${current} toggled ${side}`);
  }
  assert.equal(toggleDrawingExtend(undefined, "left"), "left", "missing legacy value starts from no extension");
});

test("settings schema derives family tabs and fields from manifest capabilities", () => {
  assert.deepEqual(getDrawingSettingsSchema("trendline").tabs, ["style", "text", "coordinates", "visibility"]);
  assert.equal(getDrawingSettingsSchema("rectangle").hasField("fillColor"), true);
  assert.equal(getDrawingSettingsSchema("rectangle").hasField("showMiddleLine"), true);
  assert.equal(getDrawingSettingsSchema("circle").hasField("showMiddleLine"), false);
  assert.equal(getDrawingSettingsSchema("fibRetracement").hasFeature("fib-levels"), true);
  assert.deepEqual(getDrawingSettingsSchema("text").tabs, ["text", "coordinates", "visibility"]);
  for (const tool of ["priceRange", "dateRange", "datePriceRange"] as const) {
    assert.equal(getDrawingSettingsSchema(tool).hasFeature("range-stats"), true, `${tool} exposes range statistics`);
    assert.equal(getDrawingSettingsSchema(tool).hasField("lineStats"), true, `${tool} exposes its statistics selection`);
    for (const field of [
      "statsLabelTextColor",
      "statsLabelOpacity",
      "statsLabelFontSize",
      "statsLabelBackground",
      "statsLabelBackgroundColor",
      "statsLabelBackgroundOpacity",
    ] as const) {
      assert.equal(getDrawingSettingsSchema(tool).hasField(field), true, `${tool} exposes ${field}`);
    }
  }
  assert.equal(getDrawingSettingsSchema("priceRange").hasFeature("range-extend"), true);
  assert.equal(getDrawingSettingsSchema("dateRange").hasFeature("range-extend"), true);
  assert.equal(getDrawingSettingsSchema("datePriceRange").hasFeature("range-extend"), false);
  assert.equal(getDrawingSettingsSchema("datePriceRange").hasField("extend"), false);
  assert.deepEqual(getDrawingSettingsSchema("long").tabs, ["inputs", "style", "visibility"]);
  assert.deepEqual(getDrawingSettingsSchema("short").tabs, ["inputs", "style", "visibility"]);
  for (const tool of ["long", "short"] as const) {
    assert.equal(getDrawingSettingsSchema(tool).hasFeature("price-label"), true);
    assert.equal(getDrawingSettingsSchema(tool).hasField("showPriceLabels"), true);
  }
  assert.equal(getDrawingSettingsSchema("short").hasField("riskValue"), true);
  const sectorSchema = getDrawingSettingsSchema("sector");
  assert.deepEqual(sectorSchema.tabs, ["style", "coordinates", "visibility"]);
  assert.equal(sectorSchema.hasFeature("fill"), true);
  assert.equal(sectorSchema.hasField("color"), true, "Sector retains its border color control");
  assert.equal(sectorSchema.hasField("fillColor"), true);
  assert.equal(sectorSchema.hasField("opacity"), true);
  assert.equal(sectorSchema.hasField("lineWidth"), true);
  assert.equal(sectorSchema.hasField("lineStyle"), false, "Sector border does not expose an unsupported line-style control");
  assert.equal(sectorSchema.hasField("text"), false, "Sector has no text settings or text rendering");
  assert.equal(sectorSchema.hasField("extend"), false, "Sector is a bounded projection and exposes no line extension");
  assert.deepEqual(getDrawingSettingsSchema("barsPattern").tabs, ["style", "coordinates", "visibility"]);
  assert.deepEqual(getDrawingSettingsSchema("ghostFeed").tabs, ["inputs", "style", "coordinates", "visibility"]);
  assert.equal(getDrawingSettingsSchema("ghostFeed").hasField("ghostFeedAverageHL"), true);
  assert.equal(getDrawingSettingsSchema("ghostFeed").hasField("ghostFeedVariance"), true);
  for (const field of ["ghostFeedUpColor", "ghostFeedDownColor", "ghostFeedBorderUpColor", "ghostFeedBorderDownColor", "ghostFeedWickColor", "ghostFeedDrawBorder", "ghostFeedDrawWick", "ghostFeedTransparency"] as const) {
    assert.equal(getDrawingSettingsSchema("ghostFeed").hasField(field), true, field);
  }
  assert.equal(getDrawingSettingsSchema("ghostFeed").templateKeys.includes("ghostFeedAverageHL"), false);
  assert.equal(getDrawingSettingsSchema("ghostFeed").templateKeys.includes("ghostFeedUpColor"), true);
  assert.equal(getDrawingSettingsSchema("ghostFeed").hasField("lineWidth"), false);
  assert.equal(getDrawingSettingsSchema("ghostFeed").hasField("lineStyle"), false);
  assert.deepEqual(getDrawingSettingsSchema("forecast").tabs, ["style", "coordinates", "visibility"]);
  assert.equal(getDrawingSettingsSchema("forecast").hasField("forecastSourceTextColor"), true);
  assert.equal(getDrawingSettingsSchema("forecast").hasField("forecastFailureBackgroundColor"), true);
  assert.equal(
    getDrawingSettingsSchema("forecast").sections.some((section) =>
      section.fields.some((field) => String(field.key) === "forecastIntermediateTextColor"),
    ),
    false,
  );
  for (const field of [
    "color",
    "opacity",
    "barsPatternMirrored",
    "barsPatternFlipped",
    "barsPatternMode",
  ] as const) {
    assert.equal(getDrawingSettingsSchema("barsPattern").hasField(field), true, field);
  }
  assert.equal(getDrawingSettingsSchema("trendline").hasField("intervalVisibility"), true);
  assert.equal(getDrawingSettingsSchema("trendline").hasField("lineEnd"), false);
  assert.equal(getDrawingSettingsSchema("trendline").hasField("lineStart"), false);
  assert.equal(getDrawingSettingsSchema("trendline").templateKeys.includes("lineEnd"), false);
  assert.equal(getDrawingSettingsSchema("trendline").templateKeys.includes("lineStart"), false);
  assert.equal(getDrawingSettingsSchema("trendline").hasField("lineStats"), true);
  assert.equal(getDrawingSettingsSchema("trendline").hasField("lineStatsPosition"), true);
  assert.equal(getDrawingSettingsSchema("trendline").hasField("alwaysShowLineStats"), true);
  assert.equal(getDrawingSettingsSchema("channel").hasField("channelLevels"), true);
  assert.equal(getDrawingSettingsSchema("channel").hasField("channelBackground"), true);
  assert.deepEqual(getDrawingSettingsSchema("regressionTrend").tabs, [
    "inputs",
    "style",
    "coordinates",
    "visibility",
  ]);
  assert.equal(getDrawingSettingsSchema("regressionTrend").coordinatePriceEditable, false);
  assert.equal(getDrawingSettingsSchema("trendline").coordinatePriceEditable, true);
  for (const tool of ["fixedVolumeProfile", "anchoredVolumeProfile"] as const) {
    const schema = getDrawingSettingsSchema(tool);
    assert.deepEqual(schema.tabs, ["inputs", "style", "coordinates", "visibility"]);
    for (const field of [
      "volumeProfileRowsLayout",
      "volumeProfileRows",
      "volumeProfileValueAreaPercent",
      "volumeProfileWidthPercent",
      "volumeProfilePlacement",
      "volumeProfileVolumeMode",
      "volumeProfileShowHistogram",
      "volumeProfileShowPointOfControl",
      "volumeProfileShowValueAreaHigh",
      "volumeProfileShowValueAreaLow",
    ] as const) assert.equal(schema.hasField(field), true, `${tool}:${field}`);
  }
  assert.equal(getDrawingSettingsSchema("fixedVolumeProfile").hasFeature("volume-profile-extend-right"), true);
  assert.equal(getDrawingSettingsSchema("fixedVolumeProfile").hasField("volumeProfileExtendRight"), true);
  assert.equal(getDrawingSettingsSchema("anchoredVolumeProfile").hasFeature("volume-profile-extend-right"), false);
  assert.equal(getDrawingSettingsSchema("anchoredVolumeProfile").hasField("volumeProfileExtendRight"), false);
  for (const field of [
    "regressionUpperDeviation",
    "regressionLowerDeviation",
    "regressionUseUpperDeviation",
    "regressionUseLowerDeviation",
    "regressionSource",
    "regressionShowBaseLine",
    "regressionShowUpperLine",
    "regressionShowLowerLine",
    "regressionExtendLines",
    "regressionShowPearsonR",
  ] as const) {
    assert.equal(getDrawingSettingsSchema("regressionTrend").hasField(field), true, field);
  }
  assert.equal(getDrawingSettingsSchema("text").hasField("points"), true);
  assert.deepEqual(getDrawingSettingsSchema("long").coordinateLabels, ["Entry", "Target", "Stop"]);
});

test("shape border style controls follow schema capabilities while retaining width", () => {
  const panel = readFileSync("src/components/chart/ObjectSettingsStylePanel.tsx", "utf8");
  const widget = readFileSync("src/components/chart/drawing/settings/DrawingSettingsFields.tsx", "utf8");
  const borderRow = /<Row label="Border">([\s\S]*?)<\/Row>/.exec(panel)?.[1];
  assert.ok(borderRow, "shape Border row exists");
  assert.match(borderRow, /<LineWidget[\s\S]*?showStyle=\{settings\.hasField\("lineStyle"\)\}/);

  const lineWidget = /export function LineWidget[\s\S]*?(?=\nexport function Select)/.exec(widget)?.[0];
  assert.ok(lineWidget, "LineWidget implementation exists");
  assert.match(
    lineWidget,
    /aria-label=\{t\("drawingSettings\.lineWidthAria"\)\} type="range"[\s\S]*?<\/div>\{showStyle && LINE_STYLES\.map/,
    "line width slider renders independently before the capability-gated line style list",
  );
  assert.match(
    lineWidget,
    /const dash = showStyle[\s\S]*?: undefined;/,
    "unsupported line styles use a solid border preview even when a legacy drawing stores a dash style",
  );
});

test("Anchored VWAP settings expose its standard-deviation band inputs", () => {
  const schema = getDrawingSettingsSchema("anchoredVWAP");
  assert.deepEqual(schema.tabs, ["inputs", "style", "coordinates", "visibility"]);
  assert.equal(schema.hasFeature("anchored-vwap-inputs" as never), true);
  assert.equal(schema.hasFeature("price-label"), true);
  assert.equal(schema.hasField("anchoredVwapSource" as keyof Drawing), true);
  assert.equal(schema.hasField("anchoredVwapCalculateBands" as keyof Drawing), true);
  assert.equal(schema.hasField("anchoredVwapBandMultiplier" as keyof Drawing), true);
});

test("settings schemas cover every current family and transactions preserve snapshots", () => {
  const families = ["trendline", "rectangle", "text", "fibRetracement", "long"] as const;
  assert.deepEqual(families.map((tool) => getDrawingSettingsSchema(tool).profile), [
    "line", "shape", "text", "fib", "position",
  ]);

  const snapshot: Drawing = { id: "t", tool: "text", color: "white", lineWidth: 1, text: "before", points: [{ time: 1, price: 2 }] };
  const preview: Drawing = { ...snapshot, text: "after", bold: true };
  const change = buildDrawingSettingsCommit(preview, snapshot);
  assert.deepEqual(change?.before, { text: "before", bold: undefined });
  assert.deepEqual(change?.after, { text: "after", bold: true });
  assert.deepEqual({ ...preview, ...buildDrawingSettingsRevert(preview, snapshot) }, { ...snapshot, bold: undefined });
});

test("template pick/apply is capability scoped and never carries geometry", () => {
  const rectangle: Drawing = { id: "r", tool: "rectangle", color: "#fff", lineWidth: 2, fillColor: "#000", points: [{ time: 1, price: 2 }, { time: 3, price: 4 }], fibLevels: [{ value: 1, enabled: true, color: "red" }] };
  const picked = pickDrawingTemplateStyle(rectangle);
  assert.equal(picked.fillColor, "#000");
  assert.equal(picked.points, undefined);
  assert.equal(picked.intervalVisibility, undefined);
  assert.equal(picked.fibLevels, undefined);
  const linePatch = applyDrawingTemplateStyle("trendline", picked);
  assert.equal(linePatch.fillColor, undefined);
  assert.equal(linePatch.color, "#fff");

  const regression: Drawing = {
    id: "regression",
    tool: "regressionTrend",
    color: "#fff",
    lineWidth: 2,
    points: [{ time: 1, price: 2 }, { time: 3, price: 4 }],
    regressionSource: "hlc3",
    regressionUpperDeviation: 1.5,
    regressionShowPearsonR: false,
  };
  const regressionTemplate = pickDrawingTemplateStyle(regression);
  assert.equal(regressionTemplate.regressionSource, "hlc3");
  assert.equal(regressionTemplate.regressionUpperDeviation, 1.5);
  assert.equal(regressionTemplate.regressionShowPearsonR, false);
  assert.equal(
    applyDrawingTemplateStyle("regressionTrend", regressionTemplate).regressionSource,
    "hlc3",
  );

  const profile: Drawing = {
    id: "profile",
    tool: "fixedVolumeProfile",
    color: "#2962ff",
    lineWidth: 1,
    points: [{ time: 1, price: 2 }, { time: 3, price: 4 }],
    volumeProfileRows: 64,
    volumeProfileRowsLayout: "ticks-per-row",
    volumeProfileValueAreaPercent: 68,
    volumeProfileWidthPercent: 45,
    volumeProfilePlacement: "left",
    volumeProfileVolumeMode: "delta",
    volumeProfileShowPointOfControl: false,
  };
  const profileTemplate = pickDrawingTemplateStyle(profile);
  assert.equal(profileTemplate.volumeProfileRows, 64);
  assert.equal(profileTemplate.volumeProfileRowsLayout, "ticks-per-row");
  assert.equal(profileTemplate.volumeProfilePlacement, "left");
  assert.equal(
    applyDrawingTemplateStyle("anchoredVolumeProfile", profileTemplate).volumeProfileVolumeMode,
    "delta",
  );
});
