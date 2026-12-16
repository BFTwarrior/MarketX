import { describe, expect, it } from "vitest";
import { barIndex, dayChange, formatDelta, hudInterval, hudTitle, hudVolume } from "./chartStatus";

const bars = [86340, 86400, 86460].map((time, i) => ({
  time, open: 10, high: 15, low: 8, close: [10, 9, 12][i], volume: 239.27,
}));

describe("chart status data", () => {
  it("selects exact bars or the latest, including the first bar and whitespace", () => {
    expect(barIndex(bars, 86340)).toBe(0);
    expect(barIndex(bars, 86400)).toBe(1);
    expect(barIndex(bars, 86401)).toBe(2);
    expect(barIndex([], 1)).toBe(-1);
    expect(formatDelta(44802.3, 44819.3, 1)).toBe("−17.0 (−0.04%)");
    expect(formatDelta(2, 0, 1)).toBe("+2.0");
    expect(hudVolume(239.27)).toBe("239.27");
    expect(hudVolume(321)).toBe("321");
  });

  it("keeps perpetual and spot, minutes and months distinct", () => {
    expect(hudTitle("BINANCE:BTCUSDT.P", "BTCUSDT", "Bitcoin", "symbol")).toBe("BTCUSDT.P");
    expect(hudTitle("BTCUSDT", "BTCUSDT", "Bitcoin", "full")).toBe("Bitcoin · BTCUSDT");
    expect(hudTitle("AAPL", undefined, "Apple Inc.", "name")).toBe("Apple Inc.");
    expect(["1m", "15m", "1H", "1D", "1M", "5s"].map(tf => hudInterval(tf, "zh")))
      .toEqual(["1", "15", "1小时", "1天", "1月", "5秒"]);
  });

  it("uses the previous UTC close, never rolling change or future quotes during replay", () => {
    const quote = { last: 110, prevClose: 100 };
    expect(dayChange(bars, "1m", "binance", quote, false)).toEqual({ price: 12, previous: 10 });
    expect(dayChange(bars, "1m", "binance", quote, true)).toEqual({ price: 12, previous: 10 });
    expect(dayChange(bars.slice(1), "1m", "binance", quote, false)).toBeUndefined();
    expect(dayChange([bars[0], bars[2]], "1m", "binance", quote, false)).toBeUndefined();
    expect(dayChange(bars, "1m", "mt5", quote, false)).toEqual({ price: 110, previous: 100 });
    expect(dayChange(bars, "1m", "mt5", quote, true)).toBeUndefined();
    expect(dayChange(bars, "1D", "mt5", quote, true)).toEqual({ price: 12, previous: 9 });
  });
});
