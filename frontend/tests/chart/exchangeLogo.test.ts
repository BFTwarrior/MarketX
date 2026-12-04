import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanExchangeName,
  formatCleanSymbol,
} from "../../src/components/chart/exchangeDisplay";

test("provider symbols are cleaned without rewriting provider-specific contract names", () => {
  assert.equal(formatCleanSymbol("BINANCE:BTCUSDT"), "BTCUSDT");
  assert.equal(formatCleanSymbol("mt5:XAUUSD.pro"), "XAUUSD.pro");
  assert.equal(formatCleanSymbol("BTCUSDT", "BTCUSDT"), "BTCUSDT");
  assert.equal(formatCleanSymbol("BTCUSDT", "  BTCUSDT-PERP  "), "BTCUSDT-PERP");
  assert.equal(formatCleanSymbol(":BTCUSDT"), "BTCUSDT");
});

test("exchange names resolve known providers and preserve unknown broker labels", () => {
  assert.equal(cleanExchangeName("Binance Spot", "binance"), "Binance");
  assert.equal(cleanExchangeName("MT5 Demo", "mt5"), "MT5");
  assert.equal(cleanExchangeName("OANDA Live", "oanda"), "OANDA");
  assert.equal(cleanExchangeName("Twelve Data", "twelvedata"), "TwelveData");
  assert.equal(cleanExchangeName("Broker-ECN"), "Broker-ECN");
});
