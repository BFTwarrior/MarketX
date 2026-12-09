import "../support/installDom";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { act, fireEvent, render } from "@testing-library/react";
import { atom, createStore, Provider } from "jotai";
import { createElement, type ComponentType } from "react";
import ts from "typescript";
import type { OrderRequest } from "../../src/types";
import type { ExecutionAccountSummary } from "../../src/types/execution";
import type { ExecutionMode, Mt5AccountSnapshot, Mt5OrderRequest, Mt5SymbolInfo } from "../../src/types/mt5";
import { getOrderTicketCopy, getMt5TicketConfirmCopy } from "../../src/i18n/tradeWorkspaceCopy";
import * as ticketMath from "../../src/components/trade/tradeTicketMath";
import * as lotSizing from "../../src/services/positionLotSizing";
import type { OrderPrefillState } from "../../src/store/tradeStore";
import * as orderRiskDefaults from "../../src/services/execution/orderRiskDefaults";

const symbol = "BINANCE:BTCUSDT";
const chartSymbol = atom(symbol);
const prefillAtom = atom<OrderPrefillState | null>(null);
const symbolInfo: Mt5SymbolInfo = {
  chartSymbol: "XAUUSD", brokerSymbol: "XAUUSDm", digits: 2, point: 0.01, tickValue: 1,
  minLot: 0.01, maxLot: 100, lotStep: 0.01, tradeMode: "full", updatedAt: 0,
};
const account = atom<Mt5AccountSnapshot | null>(null);
const selected = atom<Pick<ExecutionAccountSummary, "id" | "label" | "connectionRevision"> | null>(null);
const executionMode = atom<ExecutionMode>("simulator");
const simOrders: OrderRequest[] = [];
const mt5Orders: unknown[] = [];
const mt5Closes: unknown[] = [];
const replayOrders: Array<[OrderRequest, number]> = [];
const replay = atom(false);
const bus = new Map<string, () => void>();

// Exercise the real ticket, React lifecycle and controls with only local test
// doubles for execution, market/account stores, and dialog dragging.
function loadTicketRuntime() {
  function compile<T extends Record<string, unknown>>(name: string, load: (id: string) => unknown): T {
    const filename = resolve("src/components/trade", name);
    const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
      fileName: filename,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    });
    const exports = {} as T;
    new Function("require", "exports", outputText)(load, exports);
    return exports;
  }
  const noop = atom(null, () => undefined);
  const stubs: Record<string, unknown> = {
    "@/hooks/useI18n": { useI18n: () => ({ language: "zh" }) },
    "@/i18n/tradeWorkspaceCopy": { getOrderTicketCopy, getMt5TicketConfirmCopy },
    "@/hooks/useDraggableDialog": { useDraggableDialog: () => ({ dragHandleClassName: "" }) },
    "lucide-react": { X: () => null },
    "@/store/chartStore": { symbolAtom: chartSymbol },
    "@/store/tradeStore": {
      priceAtom: atom(100), equityAtom: atom(10_000), positionsAtom: atom([]),
      tradeSymbolAtom: atom(symbol), orderPrefillAtom: prefillAtom, activeSimAccountAtom: atom(null),
      placeOrderAtom: atom(null, (_get, _set, order: OrderRequest) => simOrders.push(order)),
      closeAllAtom: noop,
    },
    "@/store/mt5Store": {
      executionModeAtom: executionMode, mt5AccountAtom: account, mt5StatusAtom: atom((get) => get(account) ? "connected" : "disconnected"),
      mt5RiskSnapshotAtom: atom(null), mt5RequireConfirmationAtom: atom(true),
      mt5ExecutionBlockReasonAtom: atom((get) => get(account) ? null : "offline"),
      mt5SymbolInfoAtom: atom({ XAUUSD: symbolInfo }),
      placeMt5OrderAtom: atom(null, (_get, _set, order: unknown) => mt5Orders.push(order)),
      closeAllMt5Atom: atom(null, (_get, _set, request: unknown) => mt5Closes.push(request)),
    },
    "@/store/replayClientStore": {
      useReplayClientProjection: () => ({ snapshot: jotai.useAtomValue(replay) ? {} : null }),
    },
    "@/store/replayTradingClientStore": {
      useReplayTrading: () => ({
        active: jotai.useAtomValue(replay), sessionId: "replay-test", symbol, price: 90, positions: [],
        place: (order: OrderRequest, quantity: number) => replayOrders.push([order, quantity]),
      }),
    },
    "@/store/executionRegistryStore": { selectedExecutionAccountAtom: selected },
    "@/services/api/resources/executionApi": { getExecutionPropRisk: async () => ({}) },
    "@/services/market-data/symbols": { getMarketSymbol: (id: string) => id === symbol ? { provider: "binance", base: "BTC", quote: "USDT" } : { provider: "mt5" } },
    "@/hooks/useQuote": { useQuote: () => ({ ask: 101, bid: 99 }) },
    "@/services/mt5/symbolMapping": { getDefaultMt5SymbolInfo: () => symbolInfo },
    "@/services/positionLotSizing": lotSizing,
    "@/services/execution/identifiers": {
      makeClientCommandId: () => "test-id", normalizeOrderSide: (side: string) => side === "long" ? "buy" : "sell",
    },
    "@/services/execution/orderRiskDefaults": orderRiskDefaults,
    "@/utils/format": { fmtPrice: (value: number) => value.toFixed(2), fmtMoney: String },
    "@/utils/bus": {
      on: (event: string, callback: () => void) => {
        bus.set(event, callback);
        return () => bus.delete(event);
      },
    },
    "./tradeTicketMath": ticketMath,
  };
  const load = (id: string) => {
    if (Object.hasOwn(stubs, id)) return stubs[id];
    if (id === "react" || id === "react/jsx-runtime" || id === "jotai") return require(id);
    throw new Error("Unmocked ticket import: " + id);
  };
  const confirm = compile<{ LiveOrderConfirmDialog: ComponentType<{
    payload: { kind: "order"; order: Mt5OrderRequest };
    precision: number; accountName: string; canConfirm: boolean;
    onCancel: () => void; onConfirm: () => void;
  }> }>("LiveOrderConfirmDialog.tsx", load);
  stubs["./LiveOrderConfirmDialog"] = confirm;
  const ticket = compile<{ OrderTicket: ComponentType }>("OrderTicket.tsx", load);
  return { ...ticket, ...confirm };
}

const jotai = require("jotai") as typeof import("jotai");
const { OrderTicket: Ticket, LiveOrderConfirmDialog } = loadTicketRuntime();

function mountTicket() {
  simOrders.length = mt5Orders.length = replayOrders.length = mt5Closes.length = 0;
  const store = createStore();
  const view = render(createElement(Provider, { store }, createElement(Ticket)));
  const submit = () => view.container.querySelector<HTMLButtonElement>("[data-ticket-submit]")!;
  const setQuantity = (value: string) => fireEvent.change(view.getByLabelText("数量 (BTC)", { exact: true }), { target: { value } });
  return { store, view, submit, setQuantity };
}

test("direction button and shortcuts edit the draft; only explicit submit places the chosen quantity", () => {
  const { view, submit, setQuantity } = mountTicket();
  try {
    assert.equal(submit().disabled, true);
    setQuantity("0.25");
    fireEvent.click(view.getByRole("button", { name: "卖出" }));
    assert.equal(submit().textContent, "卖出 · 市价");
    act(() => bus.get("trade:buy")?.());
    act(() => bus.get("trade:sell")?.());
    assert.equal(submit().textContent, "卖出 · 市价");
    assert.equal(simOrders.length, 0);
    assert.equal(view.getByText("止损预计亏损").nextElementSibling?.textContent, "—");
    assert.equal(view.getByText("订单名义价值").nextElementSibling?.textContent, "25.00 USDT");
    fireEvent.click(submit());
    assert.equal(simOrders.length, 1);
    assert.equal(simOrders[0].quantity, 0.25);
    assert.equal(simOrders[0].side, "short");
    assert.equal(mt5Orders.length, 0);
  } finally {
    view.unmount();
  }
});

test("an active replay routes only to replay and blocked MT5 cannot fall back to simulation", () => {
  const { store, view, submit, setQuantity } = mountTicket();
  try {
    setQuantity("1e-8");
    act(() => store.set(replay, true));
    assert.equal(submit().disabled, false);
    fireEvent.click(submit());
    assert.equal(replayOrders.length, 1);
    assert.equal(replayOrders[0][1], 1e-8);
    assert.equal(simOrders.length, 0);
    act(() => store.set(replay, false));
    act(() => store.set(executionMode, "mt5"));
    assert.equal(submit().disabled, true);
    assert.ok(view.getByText("请选择已连接且可交易的 MT5 账户和可用品种。"));
    fireEvent.click(submit());
    assert.equal(mt5Orders.length, 0);
    assert.equal(simOrders.length, 0);
  } finally {
    view.unmount();
  }
});


function connectTestMt5(store: ReturnType<typeof createStore>) {
  act(() => {
    store.set(chartSymbol, symbolInfo.chartSymbol);
    store.set(account, { accountId: "mt5-test", broker: "broker", server: "demo", mode: "demo",
      currency: "USD", balance: 1000, equity: 1000, margin: 0, freeMargin: 1000,
      leverage: 100, tradeAllowed: true, updatedAt: 0 });
    store.set(selected, { id: "mt5-test", label: "演示账户", connectionRevision: 1 });
    store.set(executionMode, "mt5");
  });
}

test("MT5 rejects lost stop, minimum lot over risk, invalid fee, and unaligned prefill", () => {
  const { store, view, submit } = mountTicket();
  try {
    connectTestMt5(store);
    assert.equal(submit().disabled, true);
    fireEvent.change(view.getByLabelText("止损价"), { target: { value: "90" } });
    assert.ok(view.getByText(/最小手数已超过风险预算/));
    fireEvent.change(view.getByLabelText("每手手续费"), { target: { value: "-2" } });
    assert.ok(view.getByText("手续费须为非负数，也可以留空。"));
    fireEvent.change(view.getByLabelText("每手手续费"), { target: { value: "" } });
    act(() => store.set(prefillAtom, { version: 1, quantity: 0.019 }));
    assert.equal((view.getByLabelText("手动手数") as HTMLInputElement).value, "0.019");
    assert.ok(view.getByText(/手数须符合品种步长/));
    assert.equal(submit().disabled, true);
    assert.equal(mt5Orders.length, 0);
  } finally {
    view.unmount();
  }
});

test("MT5 confirmation is account-bound and current-symbol close keeps its broker mapping", () => {
  const { store, view, submit } = mountTicket();
  try {
    connectTestMt5(store);
    act(() => store.set(prefillAtom, { version: 1, quantity: 0.02 }));
    assert.equal(submit().disabled, false);
    fireEvent.click(submit());
    assert.equal(mt5Orders.length, 0);
    assert.ok(view.getByRole("alertdialog"));
    act(() => store.set(selected, { id: "new-account", label: "另一账户", connectionRevision: 1 }));
    assert.equal(view.queryByRole("alertdialog"), null);
    act(() => store.set(selected, { id: "mt5-test", label: "演示账户", connectionRevision: 1 }));
    assert.equal(view.queryByRole("alertdialog"), null);
    fireEvent.click(submit());
    fireEvent.click(view.getByRole("button", { name: "发送至 MT5" }));
    assert.equal(mt5Orders.length, 1);
    assert.equal((mt5Orders[0] as { volume: number }).volume, 0.02);
    assert.equal(simOrders.length, 0);
    fireEvent.click(view.getByRole("button", { name: "平仓当前品种" }));
    assert.ok(view.getByText(/只向 MT5 发送 XAUUSDm 的平仓指令/));
    fireEvent.click(view.getByRole("button", { name: "发送至 MT5" }));
    assert.deepEqual(mt5Closes, [{ clientOrderId: "test-id", chartSymbol: "XAUUSD", brokerSymbol: "XAUUSDm" }]);
  } finally {
    view.unmount();
  }
});


test("the confirmation shows the exact broker volume and disables invalidated submission", () => {
  const view = render(createElement(LiveOrderConfirmDialog, {
    payload: { kind: "order", order: {
      clientOrderId: "test", chartSymbol: "XAUUSD", brokerSymbol: "XAUUSDm",
      side: "buy", type: "market", volume: 0.00001,
    } },
    precision: 2, accountName: "演示账户", canConfirm: false,
    onCancel: () => undefined, onConfirm: () => assert.fail("invalidated confirmation must not submit"),
  }));
  try {
    assert.equal(view.getByRole("alertdialog").getAttribute("aria-modal"), "true");
    assert.ok(view.getByText("0.00001"));
    assert.ok(view.getByText("演示账户"));
    fireEvent.click(view.getByRole("button", { name: "发送至 MT5" }));
  } finally {
    view.unmount();
  }
});
