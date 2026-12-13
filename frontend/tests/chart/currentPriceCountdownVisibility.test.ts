import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

/**
 * Guards the countdown-visibility contract by source inspection.
 *
 * The current-price marker used to live inside `PriceChart.tsx`; it now lives in
 * the chart runtime's price-lines hook. The test follows the code rather than
 * pinning a file path, so a future move fails loudly here instead of silently
 * passing on a stale file.
 */
const CANDIDATE_SOURCES = [
  "../../src/components/chart/runtime/useChartPriceLines.ts",
  "../../src/components/chart/PriceChart.tsx",
];

const sources = CANDIDATE_SOURCES.map((relative) => ({
  relative,
  text: readFileSync(resolve(__dirname, relative), "utf8"),
}));

function findInOwner(pattern: RegExp) {
  const owner = sources.find((source) => pattern.test(source.text));
  assert.ok(owner, `no file matches ${pattern}`);
  return owner;
}

test("current price marker gates countdown rendering by the saved visibility setting", () => {
  const owner = findInOwner(
    /const visibleCountdown = chartSettings\.scales\.barCountdownVisible \? countdown : null;/,
  );
  assert.match(owner.text, /countdown: visibleCountdown,/);
  // The dependency list is asserted by content, not by exact formatting, so
  // re-flowing it (as the runtime split did) does not fail the test while a
  // genuinely missing dependency still does.
  const effectTail = owner.text.split("countdown: visibleCountdown,")[1];
  const dependencyList = effectTail.match(/\}\s*,\s*\[([^\]]*)\]\s*\)/);
  assert.ok(dependencyList, "missing price marker effect dependencies");
  const dependencies = dependencyList[1].split(",").map(item => item.trim());
  for (const dependency of [
    "chartSettings.scales.axisPosition",
    "chartSettings.scales.barCountdownVisible",
    "chartSettings.scales.currentPriceMarkerVisible",
    "countdown",
  ]) {
    assert.ok(
      dependencies.includes(dependency),
      `${owner.relative} should depend on ${dependency}`,
    );
  }
});
