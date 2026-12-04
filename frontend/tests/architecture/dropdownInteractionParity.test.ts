import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (file: string) => readFileSync(`src/${file}`, "utf8");

test("toolbar menus use opaque surfaces and an opaque drawing selection", () => {
  const css = source("app/globals.css");
  for (const selector of ["tv-toolbar-menu", "drawing-tool-menu"]) {
    assert.match(css, new RegExp(`\\.${selector} \\{[^}]*background: #fff;`));
    assert.match(css, new RegExp(`\\.theme-dark \\.${selector} \\{[^}]*background: rgb\\(var\\(--panel-rgb\\)\\);`));
  }
  assert.match(css, /\[data-drawing-tool-id\]\[aria-pressed="true"\][^{]*\{[^}]*background: #222;/);
});

test("shared, drawing, indicator and timeframe dropdowns have no anchor gap", () => {
  const dropdown = source("components/ui/Dropdown.tsx");
  assert.match(dropdown, /const MENU_GAP = 0;/);
  assert.doesNotMatch(dropdown, /top-full[^"\n]*\bmt-/);
  assert.doesNotMatch(source("components/toolbar/DrawingToolbar.tsx"), /rect\.right\s*\+\s*4/);
  assert.doesNotMatch(source("components/toolbar/IndicatorQuickDropdown.tsx"), /rect\.bottom\s*\+\s*2/);
  assert.doesNotMatch(source("components/toolbar/TimeframeSelector.tsx"), /rect\.bottom\s*\+\s*6/);
});

test("disabled controls get the default cursor without enabling interaction", () => {
  assert.match(source("app/globals.css"), /:disabled, \[aria-disabled="true"\] \{ cursor: default; \}/);
  assert.doesNotMatch(source("components/ui/Dropdown.tsx"), /cursor-not-allowed/);
});
