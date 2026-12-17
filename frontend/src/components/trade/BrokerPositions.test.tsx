import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, test, vi } from "vitest";
import type { Mt5Position } from "@/types/mt5";
import { mt5AccountAtom, mt5PositionsAtom } from "@/store/mt5Store";
import { BrokerPositions } from "./BrokerPositions";

const actions = vi.hoisted(() => ({
  modify: vi.fn(() => true),
  exit: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/components/ui/PlatformDialog", () => ({
  usePlatformDialog: () => ({ requestConfirm: actions.confirm, dialog: null }),
}));
vi.mock("@/hooks/useI18n", () => ({ useI18n: () => ({ language: "en" }) }));
vi.mock("./CopyTradeDialog", () => ({ CopyTradeDialog: () => null }));
vi.mock("@/services/market-data/symbols", () => ({ getMarketSymbol: () => undefined }));
vi.mock("@/services/execution/identifiers", () => ({ makeClientCommandId: () => "test" }));
vi.mock("@/store/executionRegistryStore", async () => {
  const { atom } = await import("jotai");
  return { selectedExecutionAccountAtom: atom({ id: "sandbox" }) };
});
vi.mock("@/store/mt5Store", async () => {
  const { atom } = await import("jotai");
  return {
    mt5AccountAtom: atom({ accountId: "unit", broker: "mock", server: "test" }),
    mt5PositionsAtom: atom<Mt5Position[]>([]),
    mt5PendingOrdersAtom: atom([]),
    modifyMt5OrderAtom: atom(null, actions.modify),
    cancelMt5OrderAtom: atom(null, actions.exit),
    closeMt5PositionAtom: atom(null, actions.exit),
  };
});

const row: Mt5Position = {
  ticket: "42",
  side: "long",
  symbol: "TEST",
  brokerSymbol: "TEST",
  volume: 1,
  openPrice: 100,
  currentPrice: 105,
  sl: 99,
  tp: 111,
  profit: 5,
  openedAt: 1,
  updatedAt: 1,
};

function showPosition() {
  const store = createStore();
  store.set(mt5PositionsAtom, [row]);
  render(
    <Provider store={store}>
      <BrokerPositions />
    </Provider>,
  );
  return (rows: Mt5Position[]) =>
    act(() => {
      store.set(mt5PositionsAtom, rows);
    });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(cleanup);

function beginExit() {
  let resolveExit!: (accepted: boolean) => void;
  actions.confirm.mockReturnValue(
    new Promise<boolean>((resolve) => {
      resolveExit = resolve;
    }),
  );
  click("Close position 42");
  return resolveExit;
}

test("declining a pending exit keeps the position untouched", async () => {
  showPosition();
  const resolveExit = beginExit();
  await act(async () => {
    resolveExit(false);
  });
  expect(actions.exit).not.toHaveBeenCalled();
});

test("a live price update reaches the editor and an expired ticket cannot reopen", () => {
  const update = showPosition();
  click("Edit position 42");
  click("Review changes");
  update([{ ...row, currentPrice: 97 }]);
  click("Send live modification");
  expect(actions.modify).not.toHaveBeenCalled();
  expect(screen.getByText(/opposite sides of current price/)).toBeTruthy();
  update([]);
  expect(screen.queryByRole("dialog")).toBeNull();
  update([row]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("an exit confirmation cannot target a replacement with a recycled ticket", async () => {
  const update = showPosition();
  const resolveExit = beginExit();
  update([{ ...row, openedAt: row.openedAt + 1 }]);
  await act(async () => {
    resolveExit(true);
  });
  expect(actions.exit).not.toHaveBeenCalled();
});

test("a current ticket can still exit after a price update and explicit approval", async () => {
  const update = showPosition();
  const resolveExit = beginExit();
  update([{ ...row, currentPrice: 106 }]);
  expect(actions.exit).not.toHaveBeenCalled();
  await act(async () => {
    resolveExit(true);
  });
  expect(actions.exit).toHaveBeenCalledTimes(1);
  expect(actions.exit).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
    clientOrderId: "test",
    ticket: "42",
  });
});

test("account changes discard the editor and invalidate pending confirmations", async () => {
  const store = createStore();
  store.set(mt5PositionsAtom, [row]);
  render(
    <Provider store={store}>
      <BrokerPositions />
    </Provider>,
  );
  const resolveExit = beginExit();
  click("Edit position 42");
  expect(screen.getByRole("dialog")).toBeTruthy();
  act(() => {
    store.set(mt5AccountAtom, null);
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => {
    resolveExit(true);
  });
  expect(actions.exit).not.toHaveBeenCalled();
});
