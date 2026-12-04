import assert from "node:assert/strict";
import test from "node:test";
import {
  TRADINGVIEW_COLOR_PALETTE,
  colorOpacity,
  colorWithOpacity,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  normalizeOpacity,
} from "../../src/components/ui/colorPickerModel";
import {
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettings,
} from "../../src/store/chartSettingsModel";

test("TRADINGVIEW_COLOR_PALETTE contains full 10-column palette matrix", () => {
  assert.equal(TRADINGVIEW_COLOR_PALETTE.length, 8);
  for (const row of TRADINGVIEW_COLOR_PALETTE) {
    assert.equal(row.length, 10);
    for (const hex of row) {
      assert.match(hex, /^#[0-9a-f]{6}$/i);
    }
  }
  // Up color default #089981 and down color default #f23645 are present in the primary row
  const primaryRow = TRADINGVIEW_COLOR_PALETTE[1] as readonly string[];
  assert.ok(primaryRow.includes(DEFAULT_CHART_SETTINGS.symbol.upColor.toLowerCase()));
  assert.ok(primaryRow.includes(DEFAULT_CHART_SETTINGS.symbol.downColor.toLowerCase()));
});

test("colorWithOpacity generates standard 6-char hex at 100% and 8-char hex with alpha", () => {
  const full = colorWithOpacity("#089981", 1);
  assert.equal(full, "#089981");

  const half = colorWithOpacity("#089981", 0.5);
  assert.equal(half, "#08998180");
  assert.equal(colorOpacity(half), 128 / 255);

  const sanitized = sanitizeChartSettings({
    symbol: { upColor: half, downColor: "#f23645" },
  });
  assert.equal(sanitized.symbol.upColor, "#08998180");
  assert.equal(sanitized.symbol.downColor, "#f23645");
});

test("hsvToHex and hexToHsv round-trip TradingView palette colors accurately", () => {
  const testColors = ["#089981", "#f23645", "#2962ff", "#ffffff", "#000000"];
  for (const hex of testColors) {
    const hsv = hexToHsv(hex);
    const roundTrip = hsvToHex(hsv);
    assert.equal(roundTrip.toLowerCase(), hex.toLowerCase());
  }
});
