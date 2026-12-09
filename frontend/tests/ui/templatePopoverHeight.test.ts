import assert from "node:assert/strict";
import test from "node:test";
import {
  POPOVER_MIN_USABLE_HEIGHT,
  templatePopoverAvailableHeight,
} from "../../src/components/chart/templatePopoverGeometry";

// Numbers come from the Antigravity DS-01 reproducibility run (#1920). The rule
// under test: an upward popover may never grow past the top edge of the card
// that clips it, and must stay usable in short dialogs.

test("caps the popover to the space above the trigger inside the card", () => {
  // cyclicLines: card top 418.5, trigger top 612.
  const height = templatePopoverAvailableHeight(612, 418.5);
  assert.equal(height, Math.floor(612 - 418.5 - 8));
});

test("a short dialog clamps to a usable height instead of collapsing to zero", () => {
  // Trigger almost at the card top: raw subtraction would go negative.
  const height = templatePopoverAvailableHeight(430, 442);
  assert.equal(height, POPOVER_MIN_USABLE_HEIGHT);
  assert.ok(height! > 0, "must never render an unclickable zero-height list");
});

test("returns null when no clipping ancestor exists so CSS owns the height", () => {
  assert.equal(templatePopoverAvailableHeight(600, null), null);
});

test("the previous viewport-based cap is still bounded by the card edge", () => {
  // priceNote (#1920): the old rule allowed a 20.5px overflow past the card.
  const cardTop = 442 - 196 + 8;
  const height = templatePopoverAvailableHeight(442, cardTop);
  assert.ok(height !== null);
  assert.ok(height! <= 442 - cardTop - 8, "cap must not exceed the card headroom");
});
