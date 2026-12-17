import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, expect, it } from "vitest";
import { getTradeState, resetTradeAtom } from "@/store/tradeStore";
import { PositionsTable } from "./PositionsTable";

const active = "BINANCE:BTCUSDT";
const other = "GATE:BTC_USDT";
function mark(symbol: string, time: number) {
  getTradeState().setMarket(symbol, { time, open: 100, high: 100, low: 100, close: 100, volume: 1 });
}

beforeEach(() => getDefaultStore().set(resetTradeAtom));
afterEach(cleanup);

it("disables simulated exits for an unrelated or older mark, then closes using a fresh price", () => {
  mark(active, 120);
  getTradeState().place({ symbol: active, type: "market", side: "long", quantity: 1 });
  mark(other, 180);
  render(<PositionsTable />);
  const half = screen.getByRole<HTMLButtonElement>("button", { name: "Close 50%" });
  const full = screen.getByRole<HTMLButtonElement>("button", { name: "Close 100%" });
  expect(half.disabled).toBe(true);
  expect(full.disabled).toBe(true);
  fireEvent.click(full);
  expect(getTradeState().positions[0].remaining).toBe(1);
  act(() => mark(active, 60));
  expect(full.disabled).toBe(true);
  act(() => mark(active, 240));
  expect(half.disabled).toBe(false);
  fireEvent.click(half);
  expect(getTradeState().positions[0].remaining).toBe(0.5);
  fireEvent.click(full);
  expect(getTradeState().positions[0].status).toBe("closed");
});
