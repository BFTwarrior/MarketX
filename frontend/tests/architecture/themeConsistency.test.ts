import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const css = source("src/app/globals.css");
const layout = source("src/app/layout.tsx");
const uiStore = source("src/store/uiStore.ts");
const defaults = source("src/store/workspaceDefaults.ts");
const chartTheme = source("src/components/chart/chartTheme.ts");

function themeBlock(selector: string): string {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `missing theme block: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("\n}", open);
  assert.notEqual(close, -1, `unterminated theme block: ${selector}`);
  return css.slice(open, close);
}

test("the light workspace is the boot default and owns one continuous white surface", () => {
  // The user asked for a white chart instead of a dark one; that only works if
  // the server-rendered html class, the atom default and the persisted fallback
  // all agree, otherwise the first paint flips dark again.
  assert.match(layout, /className="theme-light"/);
  assert.match(uiStore, /export const themeAtom = atom<Theme>\("light"\)/);
  assert.match(defaults, /theme: "light"/);

  const light = themeBlock(".theme-light {");
  assert.match(light, /--bg:\s*#ffffff/);
  assert.match(light, /--panel:\s*#ffffff/);
  assert.match(light, /--surface-raised:\s*#ffffff/);
  assert.match(light, /--chart-bg:\s*#ffffff/);
  // TradingView light separators, not the old blue-tinted slate.
  assert.match(light, /--border:\s*#ebebeb/);
});

test("the dark workspace keeps TradingView's measured dark palette", () => {
  const dark = themeBlock(".theme-dark {");
  assert.match(dark, /--bg:\s*#000;/);
  assert.match(dark, /--panel:\s*#131313/);
  assert.match(dark, /--border:\s*#303030/);
  assert.match(dark, /--chart-bg:\s*#000000/);
  assert.match(dark, /--text:\s*#f2f2f2/);
});

test("dark: utilities follow the app theme instead of the operating system", () => {
  // Without the custom variant every `dark:` class tracks
  // `prefers-color-scheme`, which painted light-theme panels dark on a
  // dark-OS machine (the "one black, one white" report).
  assert.match(css, /@custom-variant dark \(&:where\(\.theme-dark, \.theme-dark \*\)\);/);
});

test("a legacy persisted dark preference is migrated once, then the user wins", () => {
  assert.match(uiStore, /const THEME_USER_SET_KEY = "ui\.themeUserSet"/);
  assert.match(uiStore, /function adoptLightDefaultIfLegacy/);
  // Both hydration and the synced-settings path must consult it: the settings
  // blob is what kept re-applying `theme: "dark"` after the default changed.
  const hydrate = uiStore.slice(uiStore.indexOf("export const hydrateAtom"));
  assert.match(hydrate, /adoptLightDefaultIfLegacy/);
  const remote = uiStore.slice(uiStore.indexOf("export const applyRemoteUISettingsAtom"));
  assert.match(remote, /adoptLightDefaultIfLegacy/);
});

test("chart canvas colors stay in step with the CSS theme", () => {
  // Lightweight Charts cannot read CSS variables, so this mirror is the one
  // place where a theme change can silently leave a dark chart behind.
  assert.match(chartTheme, /background: dark \? "#000000" : "#ffffff"/);
  assert.match(chartTheme, /text: dark \? "#f2f2f2" : "#0f0f0f"/);
  assert.match(chartTheme, /border: dark \? "#303030" : "#ebebeb"/);
});
