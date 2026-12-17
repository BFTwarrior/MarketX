import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Mt5ModifyRequest, Mt5PendingOrder, Mt5Position } from "@/types/mt5";
import { Mt5OrderEditorDialog, type EditableMt5Trade } from "./Mt5OrderEditorDialog";

const modify = vi.hoisted(() => vi.fn<(request: Mt5ModifyRequest) => boolean>());
vi.mock("@/store/mt5Store", async () => {
  const { atom } = await import("jotai");
  return { modifyMt5OrderAtom: atom(null, (_get, _set, request: Mt5ModifyRequest) => modify(request)) };
});
vi.mock("@/services/market-data/symbols", () => ({ getMarketSymbol: () => ({ pricePrecision: 2 }) }));
vi.mock("@/services/execution/identifiers", () => ({ makeClientCommandId: () => "editor-test" }));

const order: Mt5PendingOrder = {
  ticket: "9007199254740993",
  symbol: "TEST",
  brokerSymbol: "TEST",
  side: "buy",
  type: "limit",
  volume: 1,
  price: 1234.56789,
  sl: 1200.12345,
  tp: 1300,
  createdAt: 0,
  updatedAt: 0,
};
const position: Mt5Position = {
  ticket: "00015",
  symbol: "TEST",
  brokerSymbol: "TEST",
  side: "short",
  volume: 1,
  openPrice: 110,
  currentPrice: 105,
  sl: 115,
  tp: 95,
  profit: 0,
  openedAt: 0,
  updatedAt: 0,
};
const pending: EditableMt5Trade = { kind: "pendingOrder", order };
const filled: EditableMt5Trade = { kind: "position", position };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  modify.mockReset();
});

test("review preserves ungrouped prices, broker precision and the exact ticket", () => {
  const close = vi.fn();
  modify.mockReturnValue(true);
  render(<Mt5OrderEditorDialog trade={pending} onClose={close} />);
  expect((screen.getByLabelText(/^Entry/) as HTMLInputElement).value).toBe("1234.56789");
  click("Review changes");
  expect(screen.getByText("#" + order.ticket)).toBeTruthy();
  expect(screen.getByText("1,234.56789")).toBeTruthy();
  expect(modify).not.toHaveBeenCalled();
  click("Send live modification");
  expect(modify).toHaveBeenCalledExactlyOnceWith({
    clientOrderId: "editor-test",
    ticket: order.ticket,
    target: "pendingOrder",
    price: order.price,
    sl: order.sl,
    tp: order.tp,
  });
  expect(close).toHaveBeenCalledOnce();
});

test("filled entries remain locked, wrong-side stops fail, and rejected changes stay open", () => {
  const close = vi.fn();
  modify.mockReturnValue(false);
  render(<Mt5OrderEditorDialog trade={filled} onClose={close} />);
  expect((screen.getByLabelText(/^Entry/) as HTMLInputElement).disabled).toBe(true);
  change(/^Stop loss/, "104");
  click("Review changes");
  expect(screen.queryByText("Send live modification")).toBeNull();
  expect(modify).not.toHaveBeenCalled();
  change(/^Stop loss/, "");
  click("Review changes");
  click("Back");
  expect(modify).not.toHaveBeenCalled();
  click("Review changes");
  click("Send live modification");
  expect(modify).toHaveBeenCalledExactlyOnceWith({
    clientOrderId: "editor-test",
    ticket: position.ticket,
    target: "position",
    sl: 0,
    tp: 95,
  });
  expect(close).not.toHaveBeenCalled();
});

test("switching tickets cancels a previous review", () => {
  const close = vi.fn();
  const view = render(<Mt5OrderEditorDialog trade={filled} onClose={close} />);
  click("Review changes");
  expect(screen.getByText("Send live modification")).toBeTruthy();
  view.rerender(<Mt5OrderEditorDialog trade={pending} onClose={close} />);
  expect(screen.queryByText("Send live modification")).toBeNull();
  expect(screen.getByText("Review changes")).toBeTruthy();
  expect(modify).not.toHaveBeenCalled();
});

test("a changed reference invalidates an unsafe review at submission time", () => {
  const close = vi.fn();
  const view = render(<Mt5OrderEditorDialog trade={filled} onClose={close} />);
  click("Review changes");
  const moved: EditableMt5Trade = { kind: "position", position: { ...position, currentPrice: 116 } };
  view.rerender(<Mt5OrderEditorDialog trade={moved} onClose={close} />);
  click("Send live modification");
  expect(modify).not.toHaveBeenCalled();
  expect(screen.getByText(/opposite sides of current price/)).toBeTruthy();
  expect(close).not.toHaveBeenCalled();
});
