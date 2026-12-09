import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  DRAWING_TOOL_MANIFEST,
  DRAWING_TOOLBAR_GROUPS,
  DRAWING_TOOLBAR_UTILITIES,
} from "../../src/types/drawingToolManifest";
import {
  drawingGroupName,
  drawingSectionName,
  drawingToolName,
} from "../../src/i18n/localization";

const EXPECTED_GROUP_ORDER = [
  "cursor",
  "lines",
  "fibonacci",
  "patterns",
  "measurements",
  "shapes",
  "annotations",
  "icons",
] as const;

const EXPECTED_TOOLS_BY_GROUP = {
  cursor: [
    "crosshair", "dotCursor", "cursor", "highlighter", "eraser",
  ],
  lines: [
    "trendline", "ray", "infoLine", "extendedLine", "trendAngle",
    "horizontal", "horizRay", "vertical", "crossLine", "channel",
    "regressionTrend", "flatTopBottom", "disjointChannel", "pitchfork",
    "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork",
  ],
  fibonacci: [
    "fibRetracement", "fibExtension", "fibChannel", "fibTimeZone",
    "fibSpeedFan", "trendFibTime", "fibCircles", "fibSpiral",
    "fibSpeedArcs", "fibWedge", "pitchfan", "gannBox",
    "gannSquareFixed", "gannSquare", "gannFan",
  ],
  patterns: [
    "xabcdPattern", "cypherPattern", "headShouldersPattern", "abcdPattern",
    "trianglePattern", "threeDrivesPattern", "elliottImpulse",
    "elliottCorrection", "elliottTriangle", "elliottDoubleCombo",
    "elliottTripleCombo", "cyclicLines", "timeCycles", "sineLine",
  ],
  measurements: [
    "long", "short", "forecast", "barsPattern", "ghostFeed", "sector",
    "anchoredVWAP", "fixedVolumeProfile", "anchoredVolumeProfile",
    "priceRange", "dateRange", "datePriceRange",
  ],
  shapes: [
    "brush", "highlighter", "arrowMarker", "arrow", "arrowMarkUp",
    "arrowMarkDown", "rectangle", "rotatedRect", "path", "circle",
    "ellipse", "polyline", "triangle", "arc", "curve", "doubleCurve",
  ],
  annotations: [
    "text", "note", "anchoredNote", "priceNote", "pin", "table",
    "callout", "comment", "priceLabel", "signpost", "flag", "image",
    "socialEmbed",
  ],
} as const;

function visibleToolIds(group: string) {
  return DRAWING_TOOLBAR_GROUPS.find((definition) => definition.id === group)?.toolIds;
}

test("drawing toolbar categories match TradingView's category order", () => {
  assert.deepEqual(DRAWING_TOOLBAR_GROUPS.map((group) => group.id), EXPECTED_GROUP_ORDER);
  assert.deepEqual(DRAWING_TOOLBAR_UTILITIES, ["measure"]);
});

test("TradingView categories expose tools in researched menu order", () => {
  for (const [group, expected] of Object.entries(EXPECTED_TOOLS_BY_GROUP)) {
    assert.deepEqual(visibleToolIds(group), expected, `${group} tool order`);
  }
});

test("Chinese toolbar names use TradingView terminology for corrected labels", () => {
  const expected = {
    extendedLine: "延长线",
    crossLine: "横线",
    disjointChannel: "不相交通道",
    fibExtension: "斐波那契趋势扩展",
    pitchfork: "分叉线",
    insidePitchfork: "内部分叉线",
    schiffPitchfork: "希夫干草叉",
    modifiedSchiffPitchfork: "改良希夫干草叉",
    cypherPattern: "赛福形态",
    threeDrivesPattern: "三驱形态",
    barsPattern: "K线形态",
    ghostFeed: "模拟K线",
    forecast: "仓位预测",
    socialEmbed: "帖子/观点",
  } as const;

  for (const [tool, name] of Object.entries(expected)) {
    assert.equal(drawingToolName("zh", tool as keyof typeof expected, ""), name, tool);
  }
  assert.deepEqual(
    DRAWING_TOOLBAR_GROUPS.map((group) => drawingGroupName("zh", group.id, "")),
    ["光标", "趋势工具", "江恩和斐波那契工具", "形态", "预测和测量工具", "几何形状", "注释工具", "图标"],
  );
});

test("trend tools use TradingView menu sections and distinct tool glyphs", () => {
  const trendToolIds = [
    "trendline", "ray", "infoLine", "extendedLine", "trendAngle",
    "horizontal", "horizRay", "vertical", "crossLine", "channel",
    "regressionTrend", "flatTopBottom", "disjointChannel", "pitchfork",
    "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork",
  ];
  const entryById = new Map(DRAWING_TOOL_MANIFEST.map((entry) => [entry.id, entry]));
  const entries = trendToolIds.map((id) => {
    const entry = entryById.get(id as (typeof DRAWING_TOOL_MANIFEST)[number]["id"]);
    assert.ok(entry, `${id} exists in the manifest`);
    return entry;
  });

  assert.deepEqual(entries.map((entry) => entry.section), [
    ...Array(9).fill("LINES"),
    ...Array(4).fill("CHANNELS"),
    ...Array(4).fill("PITCHFORKS"),
  ]);
  assert.deepEqual(
    ["LINES", "CHANNELS", "PITCHFORKS"].map((section) => drawingSectionName("zh", section)),
    ["线", "通道", "分叉线"],
  );
  assert.equal(new Set(entries.map((entry) => entry.iconKey)).size, trendToolIds.length);
});

test("Fibonacci and Gann flyout matches the TradingView order, headings, labels, and unique glyphs", () => {
  const fibIds = [
    "fibRetracement", "fibExtension", "fibChannel", "fibTimeZone",
    "fibSpeedFan", "trendFibTime", "fibCircles", "fibSpiral",
    "fibSpeedArcs", "fibWedge", "pitchfan",
  ] as const;
  const gannIds = ["gannBox", "gannSquareFixed", "gannSquare", "gannFan"] as const;
  const expectedNames = [
    "斐波那契回撤", "斐波那契趋势扩展", "斐波那契通道", "斐波那契时区",
    "斐波那契速度阻力扇", "斐波那契趋势时间", "斐波那契圈", "斐波那契螺旋",
    "斐波那契速度阻力弧", "斐波那契楔形", "倾斜扇形",
    "江恩箱", "固定江恩正方", "江恩正方", "江恩扇",
  ];
  const entries = [...fibIds, ...gannIds].map((id) => {
    const entry = DRAWING_TOOL_MANIFEST.find((candidate) => candidate.id === id);
    assert.ok(entry, `${id} exists in the manifest`);
    return entry;
  });

  assert.deepEqual(visibleToolIds("fibonacci"), [...fibIds, ...gannIds]);
  assert.deepEqual(entries.map((entry) => entry.section), [
    ...Array(fibIds.length).fill("FIBONACCI"),
    ...Array(gannIds.length).fill("GANN"),
  ]);
  assert.deepEqual(entries.map((entry) => drawingToolName("zh", entry.id, "")), expectedNames);
  assert.deepEqual(
    ["FIBONACCI", "GANN"].map((section) => drawingSectionName("zh", section)),
    ["斐波那契", "江恩"],
  );
  assert.equal(new Set(entries.map((entry) => entry.iconKey)).size, entries.length);
});

test("drawing rail arrows share a short rotation without a start delay", () => {
  const rail = readFileSync("src/components/toolbar/DrawingRailControl.tsx", "utf8");
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(rail, /className="drawing-rail-chevron"/);
  const rule = css.match(/\.drawing-rail-chevron\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(rule, /transition:\s*transform 160ms cubic-bezier\([^)]*\);/);
  assert.match(css, /\[data-rail-arrow\]\[aria-expanded="true"\] > \.drawing-rail-chevron\s*\{\s*transform: rotate\(180deg\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.drawing-rail-chevron\s*\{\s*transition-timing-function: ease-out;/);
});

test("the emoji picker limits the opening render and preserves category scroll space", () => {
  const picker = readFileSync("src/components/toolbar/EmojiPickerPopover.tsx", "utf8");
  assert.match(picker, /const showFullCatalog = useDeferredValue\(true, false\);/);
  assert.match(picker, /showFullCatalog \? section\.items : section\.items\.slice\(0, index === 0 \? 27 : 0\)/);
  assert.match(picker, /minBlockSize: gridHeight/);
  assert.match(picker, /aria-busy=\{!showFullCatalog && activeTab === "emoji"\}/);
});

test("initial toolbar tools match the official visible category defaults", () => {
  assert.deepEqual(DRAWING_TOOLBAR_GROUPS.map(group => group.defaultTool), [
    "crosshair", "trendline", "fibRetracement", "xabcdPattern", "long", "brush", "text", "emoji",
  ]);
});
