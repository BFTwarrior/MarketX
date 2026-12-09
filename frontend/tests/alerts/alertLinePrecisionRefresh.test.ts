import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

/**
 * HOOK-003 — the price label on a native alert line must follow the current
 * symbol's price precision.
 *
 * The effect that builds those labels depends on a key derived from the alerts
 * themselves. The precision is read separately from the market metadata, so
 * when it changes while the alert set stays the same — the metadata arrives
 * asynchronously after first paint, or the chart switches to a symbol that
 * happens to carry the same alerts — the key is unchanged and the effect never
 * re-runs. The labels then keep the precision of the previous value.
 *
 * Source assertion for the same reason as the other HOOK tests: this repository
 * has no React or DOM test renderer, so the effect's dependency list is the
 * observable. Re-running the effect is what refreshes the label, and the
 * dependency list is what decides whether it re-runs.
 */

const SOURCE = "src/components/chart/AlertLines.tsx";

function readSource(): string {
  return readFileSync(SOURCE, "utf8");
}

test("the label effect re-runs when the symbol precision changes", () => {
  const source = readSource();
  // Find the dependency array of the effect that owns the price lines.
  const deps = source.match(/react-hooks\/exhaustive-deps\s*\n\s*\}, \[([^\]]*)\]\);/);
  assert.ok(deps, "expected the price-line effect dependency list");
  const entries = deps[1].split(",").map((entry) => entry.trim());
  assert.ok(
    entries.includes("prec"),
    `precision must be a dependency, otherwise a precision change never refreshes the labels (got: ${entries.join(", ")})`,
  );
});

test("precision comes from the current symbol's market metadata", () => {
  const source = readSource();
  assert.match(source, /getMarketSymbol\(symbol\)\?\.pricePrecision/);
});

test("the label is formatted with that precision", () => {
  const source = readSource();
  // If the label were not formatted with `prec`, adding the dependency would
  // have no visible effect and the fix would be pointless.
  assert.match(source, /fmtPrice\(a\.price, prec\)/);
});
