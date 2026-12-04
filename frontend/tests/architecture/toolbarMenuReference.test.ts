import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

function source(relativePath: string): string {
  const absolutePath = resolve(process.cwd(), relativePath);
  assert.ok(existsSync(absolutePath), `missing expected source: ${relativePath}`);
  return readFileSync(absolutePath, "utf8");
}

const timeframeSelector = source("src/components/toolbar/TimeframeSelector.tsx");
const timeframeModel = source("src/components/toolbar/timeframeSelectorModel.ts");
const toolbar = source("src/components/toolbar/TopToolbar.tsx");

test("interval menu matches the measured compact TradingView reference while keeping unsupported intervals unavailable", () => {
  assert.match(timeframeSelector, /width=\{196\}/);
  // Surface/text colours come from the theme tokens (`--surface-raised`,
  // `--text`, `--text-muted`), whose light values reproduce the measured
  // #ffffff / #0f0f0f-ish / #707070 contrast. The selected row keeps TV's
  // theme-independent dark pill, and the metrics below are the captured ones.
  assert.match(timeframeSelector, /text-\[14px\] font-normal text-ink/);
  assert.match(timeframeSelector, /h-8 w-\[calc\(100%-8px\)\]/);
  assert.match(timeframeSelector, /text-\[11px\] font-normal text-ink-muted/);
  assert.match(timeframeSelector, /rounded-\[8px\]/);
  assert.match(timeframeSelector, /bg-\[#303030\] text-white/);
  assert.match(timeframeSelector, /favorite\s*\?\s*"text-white"/);
  assert.match(timeframeSelector, /panelClassName=/);
  assert.match(timeframeModel, /label: "1 second"[\s\S]*?\n\s*\{ label: "5 seconds"/);
  assert.match(timeframeSelector, /disabled=\{!supported\}/);
  assert.match(timeframeModel, /label: "1 minute", timeframe: "1m"/);
  assert.match(timeframeModel, /label: "5 minutes", timeframe: "5m"/);
});

test("interval group headers stay clickable so each section can be collapsed", () => {
  // Measured on TradingView Desktop 3.4.1: every group header row toggles its
  // section and flips the chevron. The header used to be a plain <div> with a
  // decorative icon, so the arrows could not be clicked at all.
  assert.match(timeframeSelector, /data-timeframe-group=\{group\.label\}/);
  assert.match(timeframeSelector, /aria-expanded=\{!collapsed\}/);
  assert.match(timeframeSelector, /onClick=\{\(\) => toggleGroup\(group\.label\)\}/);
  assert.match(timeframeSelector, /<ChevronDown[\s\S]*?!collapsed && "rotate-180"/);
  assert.match(timeframeSelector, /\{collapsed \? null : \(/);
  assert.match(timeframeModel, /export function initiallyCollapsedTimeframeGroups/);
});

test("layout menu groups compact icons into one through four views", () => {
  assert.match(toolbar, /width=\{428\}/);
  assert.match(toolbar, /<LayoutPresetGlyph preset=\{preset\}/);
  assert.match(toolbar, /data-layout-icon-rows/);
  assert.match(toolbar, /\[1, 2, 3, 4\]\.map/);
  assert.match(toolbar, /item.count === count/);
  assert.doesNotMatch(toolbar, /h-\[72px\]/);
  // The selected layout preset follows the same pressed-chip token as every
  // other selected control (light: #e0e3eb, dark: #363a45), instead of the
  // hard-coded black pill that only read correctly on the dark theme.
  assert.match(toolbar, /bg-terminal-pressed text-ink/);
  assert.match(toolbar, /LAYOUT_MENU_PRESETS/);
  assert.match(toolbar, /setChartLayoutPreset\(preset\)/);
  assert.doesNotMatch(toolbar, /layoutMenuLabel\("Replay scope"/);
  assert.match(toolbar, /<ReplayModeMenu/);
  assert.doesNotMatch(toolbar, />\s*Cloud layouts unavailable\s*</);
  assert.match(toolbar, /title=\{.*cloud.*layout/i);
  assert.match(toolbar, /disabled[\s\S]*aria-label=\{layoutMenuLabel\("Cloud layouts unavailable"/);
});

test("layout preset glyphs encode the existing one, two, and four pane arrangements", () => {
  const glyph = source("src/components/toolbar/LayoutPresetGlyph.tsx");
  assert.match(glyph, /CHART_LAYOUT_DEFINITIONS/);
  assert.match(glyph, /chartLayoutGeometry/);
  assert.match(glyph, /layoutGlyphDividers/);
  assert.match(glyph, /aria-hidden="true"/);
  assert.doesNotMatch(glyph, /h-8 w-10/);
});

test("layout icons use a single perimeter and pixel dividers instead of nested cell outlines",()=>{
  const glyph=source("src/components/toolbar/LayoutPresetGlyph.tsx");
  assert.match(glyph,/layoutGlyphDividers/);
  assert.match(glyph,/viewBox=\{compact \? "0 0 19 17" : "-1 -1 21 19"\}/);
  assert.doesNotMatch(glyph,/strokeWidth="1"/);
  assert.match(toolbar,/w-\[29px\] h-\[27px\]/);
  assert.match(toolbar,/gap-\[10px\]/);
  assert.doesNotMatch(toolbar,/layoutMenuLabel\("Chart arrangement", language\)/);
});

test("replay scope belongs to a separate top replay arrow and shares the existing mode state",()=>{
  const menu=source("src/components/toolbar/ReplayModeMenu.tsx");
  assert.match(toolbar,/data-toolbar-replay-controls[\s\S]*?data-toolbar-control="replay"[\s\S]*?<ReplayModeMenu/);
  assert.match(menu,/data-toolbar-control="replay-mode"/);
  assert.match(menu,/if \(layout === "single"\) return null/);
  // Every scope label comes from the message catalogue, so zh / zh-TW / ja / vi
  // read in their own script instead of falling back to English.
  assert.match(menu,/value: "single_chart", label: t\("replayMenu\.singleChart"\)/);
  assert.match(menu,/value: "all_charts", label: t\("replayMenu\.allCharts"\)/);
  assert.match(menu,/aria-label=\{t\("replayMenu\.type"\)\}/);
  assert.match(menu,/aria-checked=\{mode === option\.value\}/);
  assert.match(menu,/setMode\(option\.value\); close\(\)/);
  assert.doesNotMatch(menu,/toggleReplay|startReplaySession|exitReplaySession/);
});

test("drawing toolbar and replay menu carry no hard-coded bilingual ternaries",()=>{
  // Regression guard for the "zh ? A : B" pattern that left Japanese and
  // Vietnamese users with English chrome and Traditional Chinese users with
  // Simplified text. All copy now resolves through `t(...)`.
  const bilingual = /(\bzh\s*\?|isZh\s*\?|language\s*===\s*"zh"\s*\?)/;
  for (const relativePath of [
    "src/components/chart/DrawingSettingsToolbar.tsx",
    "src/components/toolbar/ReplayModeMenu.tsx",
    "src/components/chart/SaveDrawingTemplateDialog.tsx",
  ]) {
    const file = source(relativePath);
    assert.doesNotMatch(file, bilingual, `${relativePath} keeps a bilingual ternary`);
  }
  const drawingToolbar = source("src/components/chart/DrawingSettingsToolbar.tsx");
  assert.match(drawingToolbar,/t\("drawingToolbar\.lineColor"\)/);
  assert.match(drawingToolbar,/t\("drawingToolbar\.bringToFront"\)/);
  assert.match(drawingToolbar,/INTERVAL_PRESET_KEYS/);
});
