import assert from "node:assert/strict";
import { test } from "node:test";

import { OFFICIAL_DRAWING_TOOL_GLYPHS } from "../../src/components/chart/drawing/officialDrawingToolGlyphs";
import { getOfficialDrawingToolGlyph } from "../../src/components/chart/drawing/officialDrawingToolGlyphRegistry";
import { DRAWING_TOOLBAR_GROUPS } from "../../src/types/drawingToolManifest";
import { drawingToolName } from "../../src/i18n/localization";

const OFFICIAL_MENU_GROUPS = DRAWING_TOOLBAR_GROUPS.filter((group) => group.id !== "icons");

test("all TradingView drawing menu entries have a captured, distinct official SVG", () => {
  const expected = OFFICIAL_MENU_GROUPS.flatMap((group) =>
    group.toolIds.map((toolId) => `${group.id}:${toolId}`),
  );
  const entries = Object.entries(OFFICIAL_DRAWING_TOOL_GLYPHS.groups).flatMap(([groupId, tools]) =>
    (tools as readonly { id: string }[]).map((tool) => `${groupId}:${tool.id}`),
  );

  assert.equal(entries.length, 92);
  assert.deepEqual(entries, expected);
  assert.equal(new Set(entries).size, 92);

  const sourceSvg = Object.values(OFFICIAL_DRAWING_TOOL_GLYPHS.groups).flatMap((tools) =>
    (tools as readonly { svg: string }[]).map((tool) => tool.svg),
  );
  assert.equal(new Set(sourceSvg).size, 92);
});

test("official SVG capture stays limited to static path glyph markup", () => {
  const entries = Object.values(OFFICIAL_DRAWING_TOOL_GLYPHS.groups)
    .flat() as readonly { id: string; svg: string }[];

  for (const entry of entries) {
    assert.match(entry.svg, /^<svg\b[^>]*>[\s\S]*<\/svg>$/);
    const viewBox = /\bviewBox="([^"]+)"/.exec(entry.svg)?.[1];
    assert.ok(
      viewBox === undefined && entry.id === "gannSquareFixed" ||
      ["0 0 28 28", "0 0 29 31", "0 0 25 23"].includes(viewBox ?? ""),
      `${entry.id} has an expected SVG viewBox`,
    );
    assert.doesNotMatch(entry.svg, /<(?:script|foreignObject|image|use)\b/i);
    assert.doesNotMatch(entry.svg, /\son[a-z]+\s*=|(?:href|xlink:href)\s*=/i);
    assert.doesNotMatch(entry.svg, /(?:javascript:|url\s*\()/i);
    assert.doesNotMatch(entry.svg, /<(?!\/?(?:svg|g|path|circle)\b)[A-Za-z]/);
  }
});

test("group-scoped icons preserve the distinct TradingView highlighter glyphs", () => {
  const cursor = getOfficialDrawingToolGlyph("cursor", "highlighter");
  const shapes = getOfficialDrawingToolGlyph("shapes", "highlighter");

  assert.ok(cursor);
  assert.ok(shapes);
  assert.notEqual(cursor.svg, shapes.svg);
});

test("the default toolbar glyph uses its TradingView group-specific drawing icon", () => {
  for (const group of OFFICIAL_MENU_GROUPS) {
    assert.ok(
      getOfficialDrawingToolGlyph(group.id, group.defaultTool),
      `${group.id} default (${group.defaultTool}) needs an official glyph`,
    );
  }
});

test("target drawing glyph labels match the Chinese toolbar tool names", () => {
  const targetIds = new Set([
    "forecast",
    "long",
    "short",
    "barsPattern",
    "ghostFeed",
    "sector",
    "anchoredVWAP",
    "fixedVolumeProfile",
    "anchoredVolumeProfile",
    "priceRange",
    "dateRange",
    "datePriceRange",
  ]);

  for (const group of OFFICIAL_MENU_GROUPS) {
    for (const toolId of group.toolIds) {
      if (!targetIds.has(toolId)) continue;
      const glyph = getOfficialDrawingToolGlyph(group.id, toolId);
      assert.ok(glyph, `${group.id}:${toolId} has a captured TradingView glyph`);
      assert.equal(
        glyph.label,
        drawingToolName("zh", toolId as Parameters<typeof drawingToolName>[1], ""),
        `${group.id}:${toolId} glyph and toolbar labels match`,
      );
      targetIds.delete(toolId);
    }
  }

  assert.deepEqual([...targetIds], [], "all requested tools were checked");
});
