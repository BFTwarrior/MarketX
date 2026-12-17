import { expect, it } from "vitest";
import { previousDailyClose } from "./previousDailyClose";
import { normalizeBinanceQuote } from "./providers/binanceQuote";

const current = { time: 1_797_523_200, open: 99, close: 102, low: 97, high: 104, volume: 10, closed: false };
const last = { ...current, time: current.time - 86_400, close: 98, closed: true };

it("selects a contiguous completed trading day, even at an offset from UTC midnight", () => {
  const now = current.time + 42;
  expect(previousDailyClose([last, current], now)).toEqual({
    value: 98, expires: (current.time + 86_400) * 1000,
  });
  expect(previousDailyClose([last], now)).toBeUndefined();
  expect(previousDailyClose([current, { ...last, closed: false }], now)).toBeUndefined();
  expect(previousDailyClose([current, { ...last, time: last.time - 86_400 }], now)).toBeUndefined();
  expect(previousDailyClose([last, current], current.time + 86_400)).toBeUndefined();
});

it("does not treat rolling ticker reference or open prices as a completed daily close", () => {
  const event = normalizeBinanceQuote("BTCUSDT", { e: "24hrTicker", c: 102, o: 100, x: 101 });
  expect(event.type).toBe("quote");
  if (event.type === "quote") expect(event.quote.prevClose).toBeUndefined();
});
