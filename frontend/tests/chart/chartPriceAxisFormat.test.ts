import assert from "node:assert/strict";
import test from "node:test";
import {
  candlestickOptions,
  layoutOptions,
  mainPriceScaleOptions,
  panePriceScaleOptions,
} from "../../src/components/chart/chartVisualProfile";

type PricedSeries = { priceFormat?: { formatter?: (price: number) => string } };

function formatterFor(precision: number): (price: number) => string {
  const options = candlestickOptions("dark", precision) as PricedSeries;
  const formatter = options.priceFormat?.formatter;
  assert.ok(formatter, "candlestickOptions must supply a custom price formatter");
  return formatter;
}

test("price labels group the thousands like TradingView", () => {
  // TradingView prints `82,160.0`; a bare `82160.0` is what the axis used to show.
  assert.equal(formatterFor(2)(82160), "82,160.00");
  assert.equal(formatterFor(1)(82160), "82,160.0");
  assert.equal(formatterFor(2)(81922.26), "81,922.26");
});

test("price labels keep the symbol precision and never lose the decimals", () => {
  assert.equal(formatterFor(2)(83000), "83,000.00");
  assert.equal(formatterFor(0)(83000), "83,000");
  assert.equal(formatterFor(5)(1.5), "1.50000");
});

test("price labels stay stable below the grouping threshold", () => {
  assert.equal(formatterFor(2)(999), "999.00");
  assert.equal(formatterFor(2)(1000), "1,000.00");
  assert.equal(formatterFor(2)(-1234.5), "-1,234.50");
});

test("the price axis uses the same near-black as the time axis", () => {
  // The muted slate read as washed out next to TradingView's #0f0f0f axis text.
  for (const theme of ["dark", "light"] as const) {
    const axis = mainPriceScaleOptions(theme).textColor;
    assert.equal(axis, layoutOptions(theme).textColor);
    assert.equal(panePriceScaleOptions(theme).textColor, layoutOptions(theme).textColor);
  }
});
