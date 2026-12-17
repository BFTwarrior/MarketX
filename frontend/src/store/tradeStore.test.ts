import { getDefaultStore } from "jotai";
import { beforeEach, expect, it } from "vitest";
import { getTradeState, resetTradeAtom } from "./tradeStore";

const a = "BINANCE:BTCUSDT";
const b = "GATE:BTC_USDT";
const mark = (symbol: string, close: number, time: number) =>
  getTradeState().setMarket(symbol, { time, open: close, high: close, low: close, close, volume: 1 });
const buy = { symbol: a, side: "long", quantity: 1 } as const;
beforeEach(() => getDefaultStore().set(resetTradeAtom));

it("only fills, marks and exits on the matching simulated instrument without mutating earlier snapshots", () => {
  mark(a, 100, 60);
  getTradeState().place({ ...buy, type: "limit", price: 98, takeProfit: 110 });
  const pending = getTradeState().positions[0];
  mark(b, 90, 120);
  expect(getTradeState().positions[0].status).toBe("pending");
  mark(a, 98, 180);
  expect(pending.fills).toEqual([]);
  expect(getTradeState().positions[0].status).toBe("open");
  mark(a, 103, 240);
  expect(getTradeState().positions[0].unrealizedPnl).toBe(5);
  mark(b, 115, 300);
  getTradeState().closePosition(pending.id);
  expect(getTradeState().positions[0].status).toBe("open");
  mark(a, 112, 360);
  expect(getTradeState().positions[0]).toMatchObject({ status: "closed", realizedPnl: 12 });
  expect(getTradeState().equity).toBe(10_012);
});

it("uses the active mark for simulated market orders and rejects stale or unrelated marks", () => {
  mark(b, 100, 60);
  getTradeState().place({ ...buy, type: "market" });
  expect(getTradeState().positions).toHaveLength(0);
  mark(a, 99, 120);
  getTradeState().place({ ...buy, type: "market", stopLoss: 94 });
  const initial = getTradeState().positions[0];
  expect(initial.entry).toBe(99);
  mark(a, 90, 60);
  expect(getTradeState().positions[0].status).toBe("open");
  getTradeState().closePosition(initial.id, 0.5);
  expect(initial.fills).toHaveLength(1);
  mark(a, 93, 180);
  expect(getTradeState().positions[0]).toMatchObject({ status: "closed", realizedPnl: -2.5 });
});
