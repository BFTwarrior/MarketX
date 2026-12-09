import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("reference toolbar, popup and dialog surfaces share the observed font stack",()=>{
  const css=readFileSync("src/app/globals.css","utf8");
  assert.match(css,/\[data-top-toolbar\],[\s\S]*?\[data-dropdown-portal\],[\s\S]*?\.platform-dialog[\s\S]*?font-family:\s*var\(--font-sans\)/);
  assert.match(css,/--font-sans:\s*"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Ubuntu, sans-serif/);
  assert.match(css,/\.theme-light \[data-top-toolbar\][\s\S]*?--text-rgb:\s*15 15 15/);
});

test("settings tab selected colors come from the active theme tokens",()=>{
  const css=readFileSync("src/components/chart/settings/settingsReference.module.css","utf8");
  const dialog=readFileSync("src/components/chart/settings/ChartSettingsDialogShell.tsx","utf8");
  const selectedRule=css.match(/\.referenceTab\[aria-selected="true"\]\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(selectedRule,/background-color:\s*var\(--hover\);[\s\S]*color:\s*var\(--text\);/);
  assert.doesNotMatch(selectedRule,/!important/);
  assert.doesNotMatch(dialog,/bg-\[#f1f1f1\]|text-\[#202124\]|dark:bg-terminal-hover dark:text-ink/);
  assert.match(dialog,/styles\.referenceTab/);
});
