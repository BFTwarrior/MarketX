import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types";
import {
  intervalVisibilityForPreset,
  isDrawingVisibleAtTimeframe,
  matchesDrawingIntervalPreset,
  normalizeDrawingIntervalVisibility,
  defaultDrawingVisibilityRanges,
  rangesFromTimeframes,
  toggleDrawingInterval,
  updateDrawingIntervalCategory,
  updateVisibilityRange,
} from "../../src/components/chart/drawing/visibility/drawingIntervalVisibility";

const drawing = (intervalVisibility?: Drawing["intervalVisibility"]): Drawing => ({
  id: "visibility-ranges",
  tool: "trendline",
  color: "#2962ff",
  lineWidth: 1.5,
  points: [{ time: 1, price: 2 }, { time: 3, price: 4 }],
  intervalVisibility,
});

/**
 * TradingView expresses visibility as per-unit bands ("minutes 1-59") rather
 * than a list of concrete intervals. That model is what lets a 7-minute chart
 * stay visible without the interval catalog ever listing it.
 */
test("interval bands decide visibility for widths outside the catalog", () => {
  const visibility = {
    timeframes: [],
    ranges: [
      { unit: "m" as const, from: 1, to: 59, enabled: true },
      { unit: "H" as const, from: 1, to: 24, enabled: true },
    ],
  };
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "7m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "45m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "1H"), true);
  // Days have no band, so they stay hidden.
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "1D"), false);
});

test("a narrowed or disabled band hides the interval", () => {
  const narrow = {
    timeframes: [],
    ranges: [{ unit: "m" as const, from: 1, to: 10, enabled: true }],
  };
  assert.equal(isDrawingVisibleAtTimeframe(drawing(narrow), "5m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(narrow), "15m"), false);

  const disabled = {
    timeframes: [],
    ranges: [{ unit: "m" as const, from: 1, to: 59, enabled: false }],
  };
  assert.equal(isDrawingVisibleAtTimeframe(drawing(disabled), "5m"), false);
});

test("legacy drawings that only list intervals keep working", () => {
  const legacy: Drawing["intervalVisibility"] = { timeframes: ["5m", "15m"] };
  assert.equal(isDrawingVisibleAtTimeframe(drawing(legacy), "5m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(legacy), "1H"), false);
});

test("normalising keeps custom widths instead of dropping them", () => {
  const normalized = normalizeDrawingIntervalVisibility({ timeframes: ["5m", "7m", "bogus"] });
  assert.deepEqual(normalized?.timeframes, ["5m", "7m"]);
  assert.equal(normalized?.ranges, undefined);
});

test("tick and range chart visibility can be toggled and persisted independently", () => {
  const ticksDisabled = updateDrawingIntervalCategory(undefined, "ticks", false)!;
  const visibility = updateDrawingIntervalCategory(ticksDisabled, "range", false)!;
  const normalized = normalizeDrawingIntervalVisibility(visibility);
  assert.equal(normalized?.showOnTicks, false);
  assert.equal(normalized?.showOnRange, false);

  assert.equal(isDrawingVisibleAtTimeframe(drawing(normalized), "10t"), false);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(normalized), "5m", "range"), false);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(normalized), "5m", "candles"), true);

  const ticksEnabled = updateDrawingIntervalCategory(normalized, "ticks", true)!;
  const rangeEnabled = updateDrawingIntervalCategory(ticksEnabled, "range", true)!;
  assert.equal(isDrawingVisibleAtTimeframe(drawing(rangeEnabled), "10t"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(rangeEnabled), "5m", "range"), true);
  assert.equal(rangeEnabled.timeframes.includes("5m"), true);
});

test("tick and range visibility default on for existing interval configurations", () => {
  const visibility = normalizeDrawingIntervalVisibility({ timeframes: ["5m"] });
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "10t"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "5m", "range"), true);
});

test("fresh drawing visibility starts with every duration band enabled", () => {
  const bands = defaultDrawingVisibilityRanges();
  assert.deepEqual(bands.map((band) => band.unit), ["s", "m", "H", "D", "W", "M"]);
  assert.ok(bands.every((band) => band.enabled));
});

test("updating a band mirrors the result back into the legacy list", () => {
  const next = updateVisibilityRange(undefined, "m", { from: 1, to: 10 });
  const band = next.ranges?.find((entry) => entry.unit === "m");
  assert.deepEqual(band, { unit: "m", from: 1, to: 10, enabled: true });
  assert.ok(next.timeframes.includes("5m"));
  assert.equal(next.timeframes.includes("15m"), false);
});

test("band edges are clamped to the limits the editor offers", () => {
  // Minutes top out at 59 and never drop below 1.
  const next = updateVisibilityRange(undefined, "m", { from: -5, to: 999 });
  const band = next.ranges?.find((entry) => entry.unit === "m");
  assert.deepEqual(band, { unit: "m", from: 1, to: 59, enabled: true });
});

test("every band derived from an explicit list is present exactly once", () => {
  const bands = rangesFromTimeframes(["5m", "2H", "1D"]);
  assert.deepEqual(
    bands.map((entry) => entry.unit),
    ["s", "m", "H", "D", "W", "M"],
  );
  assert.equal(bands.find((entry) => entry.unit === "m")?.enabled, true);
  assert.equal(bands.find((entry) => entry.unit === "H")?.enabled, true);
  assert.equal(bands.find((entry) => entry.unit === "D")?.enabled, true);
  assert.equal(bands.find((entry) => entry.unit === "s")?.enabled, false);
});

test("legacy interval lists derive bands for custom widths too", () => {
  // A 7-minute chart predates the band model, but its minutes band must open
  // on the exact width rather than on the whole 1..59 range.
  const minutes = rangesFromTimeframes(["7m"]).find((entry) => entry.unit === "m");
  assert.deepEqual(minutes, { unit: "m", from: 7, to: 7, enabled: true });
});

test("editing one band preserves the exact span of a legacy interval list", () => {
  const legacy: Drawing["intervalVisibility"] = { timeframes: ["5m", "15m"] };
  const minutesBefore = rangesFromTimeframes(legacy.timeframes).find((entry) => entry.unit === "m");
  assert.deepEqual(minutesBefore, { unit: "m", from: 5, to: 15, enabled: true });

  const next = updateVisibilityRange(legacy, "H", { from: 2, to: 6, enabled: true });
  assert.deepEqual(next.ranges?.find((entry) => entry.unit === "m"), {
    unit: "m",
    from: 5,
    to: 15,
    enabled: true,
  });
  // The old band derivation widened minutes to 1..59, silently making the
  // drawing visible on 1m..45m as soon as any band was edited. The exact span
  // still covers 10m because it lies between the two selected widths. 10m is a
  // custom interval now, so it is absent from the legacy mirror list but still
  // visible through the authoritative bands.
  assert.equal(next.timeframes.includes("1m"), false);
  assert.equal(next.timeframes.includes("3m"), false);
  assert.equal(next.timeframes.includes("30m"), false);
  assert.equal(next.timeframes.includes("45m"), false);
  assert.equal(next.timeframes.includes("10m"), false);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(next), "10m"), true);
  assert.equal(next.timeframes.includes("5m"), true);
  assert.equal(next.timeframes.includes("15m"), true);
  assert.equal(next.timeframes.includes("2H"), true);
});

test("editing one band keeps every other band and its enabled flag", () => {
  const start = updateVisibilityRange(undefined, "m", { from: 3, to: 20 });
  const narrowed = updateVisibilityRange(start, "H", { from: 2, to: 6 });
  assert.deepEqual(narrowed.ranges?.find((entry) => entry.unit === "m"), {
    unit: "m",
    from: 3,
    to: 20,
    enabled: true,
  });
  assert.deepEqual(narrowed.ranges?.find((entry) => entry.unit === "H"), {
    unit: "H",
    from: 2,
    to: 6,
    enabled: true,
  });

  // Disabling keeps the bounds so the band can be switched back on unchanged.
  const disabled = updateVisibilityRange(narrowed, "H", { enabled: false });
  assert.deepEqual(disabled.ranges?.find((entry) => entry.unit === "H"), {
    unit: "H",
    from: 2,
    to: 6,
    enabled: false,
  });
  assert.equal(isDrawingVisibleAtTimeframe(drawing(disabled), "3H"), false);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(disabled), "5m"), true);
});

test("toggling an interval keeps existing ranges instead of dropping them", () => {
  const visibility: NonNullable<Drawing["intervalVisibility"]> = {
    timeframes: ["5m", "15m"],
    ranges: [
      { unit: "m" as const, from: 5, to: 15, enabled: true },
      { unit: "H" as const, from: 1, to: 4, enabled: true },
    ],
  };
  const next = toggleDrawingInterval(visibility, "1H");
  assert.deepEqual(next?.ranges, visibility.ranges);
  assert.ok(next?.timeframes.includes("1H"));
  assert.ok(next?.timeframes.includes("5m"));
});

test("a coarse preset never matches a band-backed drawing", () => {
  const banded: NonNullable<Drawing["intervalVisibility"]> = {
    timeframes: ["15m"],
    ranges: [{ unit: "m" as const, from: 15, to: 15, enabled: true }],
  };
  assert.equal(matchesDrawingIntervalPreset(banded, "current", "15m"), false);
  // Choosing one is an explicit reset back to the coarse interval list.
  const reset = intervalVisibilityForPreset("current", "15m");
  assert.deepEqual(reset, { timeframes: ["15m"] });
  assert.equal(reset?.ranges, undefined);
});
