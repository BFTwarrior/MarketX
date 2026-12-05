import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("reference toolbar, popup and dialog surfaces share the observed font stack",()=>{
  const css=readFileSync("src/app/globals.css","utf8");
  assert.match(css,/\[data-top-toolbar\],[\s\S]*?\[data-dropdown-portal\],[\s\S]*?\.platform-dialog[\s\S]*?font-family:\s*var\(--font-sans\)/);
  assert.match(css,/--font-sans:\s*"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Ubuntu, sans-serif/);
  assert.match(css,/\.theme-light \[data-top-toolbar\][\s\S]*?--text-rgb:\s*15 15 15/);
});

test("settings tab selected color follows the light application theme, regardless of OS dark preference",()=>{
  const css=readFileSync("src/components/chart/settings/settingsReference.module.css","utf8");
  const dialog=readFileSync("src/components/chart/settings/ChartSettingsDialogShell.tsx","utf8");
  assert.match(css,/:global\(\.theme-light\) \.referenceTab\[aria-selected="true"\][\s\S]*?background-color:\s*#f2f2f2\s*!important/);
  assert.match(css,/:global\(\.theme-light\) \.referenceTab\[aria-selected="true"\][\s\S]*?color:\s*#0f0f0f\s*!important/);
  assert.match(dialog,/styles\.referenceTab/);
});
