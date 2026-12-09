import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { SMC_MENU_ITEMS } from "../../src/components/chart/smcMenuItems";
import { DEFAULT_SMC_SETTINGS } from "../../src/store/workspaceDefaults";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const smcLayer = source("src/components/smc/SmcLayer.tsx");
const indicatorMenuRows = source("src/components/toolbar/indicatorMenuRows.tsx");

/**
 * The SMC list that both platform menus actually render is `SmcIndicatorList`
 * in indicatorMenuRows.tsx. A component named SmcMenu used to sit next to it
 * and was never rendered; the assertions below pinned that dead file, so they
 * could never fail. They now pin the live component, and they are scoped to its
 * function body so an unrelated mention elsewhere cannot make them pass.
 */
function smcIndicatorListSource(sourceText: string): string {
  const lines = sourceText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith("export function SmcIndicatorList"));
  assert.notEqual(start, -1, "SmcIndicatorList must exist in indicatorMenuRows.tsx");
  // The body runs to the next top-level declaration. Neither a whole-file regex
  // nor "the first line starting with }" works here: the props type closes with
  // `}: {` at column 0 five lines in, which would slice off the entire body.
  const nextDeclaration = lines.findIndex(
    (line, index) => index > start && (line.startsWith("export function ") || line.startsWith("export const ")),
  );
  assert.notEqual(nextDeclaration, -1, "SmcIndicatorList must be followed by another top-level export");
  // Trim back to the function's own closing brace so a JSDoc block belonging to
  // the next declaration does not drift into the slice.
  const end = lines.findLastIndex(
    (line, index) => index > start && index < nextDeclaration && line === "}",
  );
  assert.notEqual(end, -1, "SmcIndicatorList must close with a column-0 brace");
  return lines.slice(start, end + 1).join("\n");
}

const smcIndicatorList = smcIndicatorListSource(indicatorMenuRows);

const supportedFeatures = [
  "structure",
  "swings",
  "fvg",
  "orderBlocks",
  "liquidity",
  "displacement",
  "sessions",
  "killzones",
] as const;

test("SMC menu and persisted defaults expose exactly the supported overlays", () => {
  const expected = [...supportedFeatures].sort();
  assert.deepEqual(
    SMC_MENU_ITEMS.map((item) => item.key).sort(),
    expected,
  );
  assert.deepEqual(Object.keys(DEFAULT_SMC_SETTINGS).sort(), expected);
  // Row labels become the list text, so the catalog itself has to stay usable:
  // unique, non-empty and free of the mojibake a bad paste would leave.
  const labels = SMC_MENU_ITEMS.map((item) => item.label);
  assert.equal(new Set(labels).size, labels.length, "SMC labels must be unique");
  for (const label of labels) {
    assert.ok(label.trim().length > 0, `SMC label must not be blank: ${JSON.stringify(label)}`);
    assert.doesNotMatch(label, /[Ã¢ï¿½]/, `SMC label must not contain mojibake: ${label}`);
  }
});

test("SMC canvas stays above the chart", () => {
  // Each utility is asserted on its own so inserting or reordering a class
  // (will-change-transform, a different sort order) stays green, while dropping
  // one still fails. Whole-file token matching is safe here only because each of
  // these four appears exactly once in this file; if SmcLayer ever grows a second
  // inset-0 or absolute, tighten these to the line that carries z-[2].
  //
  // The eight projection variable names and `const LIMITS` that used to be pinned
  // here were rename-brittle and behaviour-blind (they passed even when a
  // projection was computed from the wrong input), so they are gone.
  assert.match(smcLayer, /\bpointer-events-none\b/);
  assert.match(smcLayer, /\babsolute\b/);
  assert.match(smcLayer, /\binset-0\b/);
  assert.match(smcLayer, /\bz-\[2\]/); // no trailing \b: "]" is not a word character
});

test("SMC canvas text stays renderer-safe", () => {
  // Both are negative guards for real rendering hazards: canvas text cannot use
  // CSS variables, and a bad paste leaves mojibake that renders as empty boxes.
  assert.doesNotMatch(smcLayer, /var\(--font/);
  assert.doesNotMatch(smcLayer, /[âš¡âœ•Ã¢ï¿½]/);
});

test("SMC list consumes the shared catalog and renders the checkmark", () => {
  // Consumption, not mere presence: the list builds its rows from the catalog.
  assert.match(smcIndicatorList, /SMC_MENU_ITEMS\.filter\(/);
  // The catalog is consumed through the search predicate, not just iterated:
  // without this, replacing the predicate with `() => false` would still match.
  assert.match(smcIndicatorList, /item\.label\.toLowerCase\(\)\.includes\(normalized\)/);
  assert.match(smcIndicatorList, /<Check size=\{10\}/);
  assert.doesNotMatch(smcIndicatorList, /[Ã¢ï¿½]/);
});
