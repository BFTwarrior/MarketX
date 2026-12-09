import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_SMC_SETTINGS,
  DEFAULT_UI_SETTINGS,
  RIGHT_SIDE_PANEL_WIDTH,
} from "../../src/store/workspaceDefaults";

test("workspace UI defaults keep the bottom panel collapsed", () => {
  assert.equal(DEFAULT_UI_SETTINGS.bottomOpen, false);
  // The right dock default must equal the alerts panel width, otherwise
  // switching watchlist <-> alerts moves the chart (it used to jump 23px).
  assert.deepEqual(DEFAULT_UI_SETTINGS.panels, {
    right: RIGHT_SIDE_PANEL_WIDTH,
    bottom: 240,
    left: 52,
  });
  assert.equal(RIGHT_SIDE_PANEL_WIDTH, 302);
});

test("SMC overlays default to all disabled", () => {
  assert.deepEqual(DEFAULT_SMC_SETTINGS, {
    structure: false,
    fvg: false,
    orderBlocks: false,
    liquidity: false,
    displacement: false,
    sessions: false,
    killzones: false,
    swings: false,
  });
});
