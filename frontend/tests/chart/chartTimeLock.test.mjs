import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function loadController() {
  const file = "src/components/chart/chartTimeLock.ts";
  const source = readFileSync(file, "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports });
  return module.exports.installChartTimeLock;
}

test("lock projects the captured candle time again after the viewport changes", () => {
  const install = loadController();
  let coordinate = 80;
  let axisWidth = 70;
  let rangeListener;
  const options = [];
  const projections = [];
  const scale = {
    timeToCoordinate: (time) => { assert.equal(time, 1700000000); return coordinate; },
    subscribeVisibleLogicalRangeChange: (listener) => { rangeListener = listener; },
    unsubscribeVisibleLogicalRangeChange: (listener) => { assert.equal(listener, rangeListener); rangeListener = null; },
  };
  const chart = { timeScale: () => scale, applyOptions: (value) => options.push(value) };
  const controller = install(chart, 1700000000, () => axisWidth, (x) => projections.push(x));
  assert.equal(projections.at(-1), 150);
  assert.equal(options[0].crosshair.vertLine.visible, false);
  assert.equal(options[0].crosshair.vertLine.labelVisible, false);
  assert.equal("horzLine" in options[0].crosshair, false);
  coordinate = 125;
  rangeListener();
  assert.equal(projections.at(-1), 195);
  axisWidth = 20;
  controller.update();
  assert.equal(projections.at(-1), 145);
  coordinate = null;
  rangeListener();
  assert.equal(projections.at(-1), null);
  controller.dispose();
  assert.equal(rangeListener, null);
});

test("invalid captured time is rejected before any chart changes", () => {
  const install = loadController();
  assert.throws(() => install({}, NaN, () => 0, () => {}));
});

function loadMenuGroups(bulk = { drawings: [], remove() {} }) {
  const file = "src/components/chart/ChartContextMenu.tsx";
  const source = readFileSync(file, "utf8").replace("function useContextMenuGroups(", "export function useContextMenuGroups(");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  const requireStub = (id) => {
    if (id === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (id === "jotai") return { useAtomValue: () => [], useSetAtom: () => () => {} };
    if (id.endsWith("useI18n")) return { useI18n: () => ({ t: (key, args) => key === "chartMenu.removeDrawingsCount" ? `${key}:${args.count}` : key }) };
    if (id.endsWith("useDrawingBulkActions")) return { useDrawingBulkActions: () => bulk };
    if (id.endsWith("replayClientStore")) return { useReplayClientProjection: () => ({ snapshot: null }) };
    if (id.endsWith("symbols")) return { getMarketSymbol: () => ({ pricePrecision: 2 }) };
    if (id.endsWith("format")) return { fmtPrice: String };
    return {};
  };
  runInNewContext(code, { module, exports: module.exports, require: requireStub, console });
  return module.exports.useContextMenuGroups;
}

test("plot menu locks the clicked candle timestamp, never the fallback", () => {
  const groups = loadMenuGroups();
  let locked = null;
  const props = {
    state: { visible: true, x: 20, y: 20, price: 100, time: 1700000000, lockTime: 1600000000 },
    symbol: "BINANCE:BTCUSDT", candles: [], onLockTime: (time) => { locked = time; },
    onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right",
  };
  const items = groups(props).flat();
  const lock = items.find((item) => item.id === "lock");
  assert.equal(lock.disabled, false);
  lock.action();
  assert.equal(locked, 1600000000);
  for (const id of ["sell", "buy", "order"]) assert.equal(items.find((item) => item.id === id).disabled, true);
  const missing = groups({ ...props, state: { ...props.state, lockTime: undefined } }).flat().find((item) => item.id === "lock");
  assert.equal(missing.disabled, true);
});

test("unsupported series information is disabled instead of opening the watchlist", () => {
  const groups = loadMenuGroups();
  const props = {
    state: { visible: true, target: "series", x: 0, y: 0, price: 100, time: 1 },
    symbol: "BINANCE:BTCUSDT", candles: [], onLockTime() {}, onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right",
  };
  const info = groups(props).flat().find((item) => item.id === "info");
  assert.equal(info.disabled, true);
  assert.equal(info.action, undefined);
});

test("presentation keeps native vertical crosshair hidden while the time lock is active", () => {
  const file = "src/components/chart/runtime/useChartPresentation.ts";
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  let effects = [];
  const requireStub = (id) => {
    if (id === "react") return { useLayoutEffect: (effect, deps) => effects.push({ effect, deps }) };
    if (id.endsWith("priceChartModel")) return { drawingCursorCrosshairOptions: () => ({ vertLine: { visible: true, labelVisible: true }, horzLine: { visible: true } }) };
    if (id.endsWith("chartPriceScaleSide")) return { chartPriceScaleSide: () => "right" };
    return {};
  };
  runInNewContext(code, { module, exports: module.exports, require: requireStub });
  const writes = [];
  const rt = { chart: { current: { applyOptions: (options) => writes.push(options) } }, candleSeries: {}, appliedTimeframe: {} };
  const options = { theme: "light", activeDrawingTool: "crosshair", ready: true, chartSettings: { scales: { axisPosition: "right" } }, timeLockActive: true };
  module.exports.useChartPresentation(rt, options);
  effects[1].effect();
  assert.equal(writes.at(-1).crosshair.vertLine.visible, false);
  assert.equal(writes.at(-1).crosshair.vertLine.labelVisible, false);
  assert.equal(writes.at(-1).crosshair.horzLine.visible, true);
  assert.equal(effects[1].deps.at(-1), true, "lock state must trigger reapplication");
  effects = [];
  module.exports.useChartPresentation(rt, { ...options, timeLockActive: false });
  assert.equal(effects[1].deps.at(-1), false);
  effects[1].effect();
  assert.equal(writes.at(-1).crosshair.vertLine.visible, true);
});

test("chart assembly passes its time-lock state to presentation", () => {
  const source = readFileSync("src/components/chart/PriceChart.tsx", "utf8");
  assert.match(source, /timeLockActive:\s*lockedTime\s*!==\s*null/);
});
test("locked line uses the measured dash and places its icon above an independent daily date label", () => {
  const file = "src/components/chart/ChartLockedTimeLine.tsx";
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  const requireStub = (id) => {
    if (id === "react") return { useLayoutEffect() {}, useState: () => [{ x: 100, axisHeight: 24 }, () => {}] };
    if (id === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (id === "lucide-react") return { LockKeyhole: "lock-icon" };
    if (id.endsWith("chartTheme")) return { chartColors: () => ({ crosshair: "#9c9c9c", timeLabelBg: "black" }), makeTimeFormatter: () => () => "fallback" };
    return {};
  };
  runInNewContext(code, { module, exports: module.exports, require: requireStub, Intl, Date, Math });
  const root = module.exports.ChartLockedTimeLine({ chart: {}, container: {}, time: Date.parse("2026-09-28T00:00:00Z") / 1000, timeframe: "1D", timeZone: "UTC", language: "zh", theme: "light" });
  const nodes = root.props.children;
  const line = nodes.find((node) => node.props["data-chart-lock-line"] !== undefined);
  const icon = nodes.find((node) => node.props["data-chart-lock-icon"] !== undefined);
  const label = nodes.find((node) => node.props["data-chart-lock-label"] !== undefined);
  assert.match(line.props.style.backgroundImage, /5px.*11px/);
  assert.equal(label.props.children, "周一 2026-09-28");
  assert.ok(icon.props.style.bottom >= label.props.style.bottom + label.props.style.height);
  const otherZone = module.exports.ChartLockedTimeLine({ chart: {}, container: {}, time: Date.parse("2026-09-28T00:00:00Z") / 1000, timeframe: "1D", timeZone: "America/New_York", language: "zh", theme: "light" });
  assert.equal(otherZone.props.children.find((node) => node.props["data-chart-lock-label"] !== undefined).props.children, "周日 2026-09-27");
  const intraday = module.exports.ChartLockedTimeLine({ chart: {}, container: {}, time: 1, timeframe: "1m", timeZone: "UTC", language: "zh", theme: "light" });
  assert.equal(intraday.props.children.find((node) => node.props["data-chart-lock-label"] !== undefined).props.children, "fallback");
});

test("plot lock item retains its label and exposes checked state only while locked", () => {
  const groups = loadMenuGroups();
  const props = { state: { visible: true, x: 0, y: 0, price: 1, time: 1, lockTime: 1 }, symbol: "BINANCE:BTCUSDT", candles: [], onLockTime() {}, onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right" };
  const locked = groups({ ...props, timeLockActive: true }).flat().find((item) => item.id === "lock");
  const unlocked = groups({ ...props, timeLockActive: false }).flat().find((item) => item.id === "lock");
  assert.equal(locked.label, unlocked.label);
  assert.equal(locked.checked, true);
  assert.equal(unlocked.checked, false);
});

test("plot drawing removal only appears for a scoped nonempty drawing set", () => {
  let removed = false;
  const groups = loadMenuGroups({ drawings: [{ id: "a" }, { id: "b" }], remove: (scope) => { removed = scope.kind === "all"; } });
  const props = { state: { visible: true, x: 0, y: 0, price: 1, time: 1 }, symbol: "BINANCE:BTCUSDT", candles: [], onLockTime() {}, onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right", canManageDrawings: true };
  const item = groups(props).flat().find((row) => row.id === "removeDrawings");
  assert.ok(item);
  assert.equal(item.label, "chartMenu.removeDrawingsCount:2");
  item.action();
  assert.equal(removed, true);
  assert.equal(groups({ ...props, canManageDrawings: false }).flat().some((row) => row.id === "removeDrawings"), false);
  const emptyGroups = loadMenuGroups({ drawings: [], remove() {} });
  assert.equal(emptyGroups(props).flat().some((row) => row.id === "removeDrawings"), false);
});

test("plot template parent is enabled without wiring a save action", () => {
  const groups = loadMenuGroups();
  const props = { state: { visible: true, x: 0, y: 0, price: 1, time: 1 }, symbol: "BINANCE:BTCUSDT", candles: [], onLockTime() {}, onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right" };
  const item = groups(props).flat().find((row) => row.id === "template");
  assert.equal(Boolean(item.disabled), false);
  assert.equal(item.submenu, true);
  assert.equal(item.action, undefined);
  assert.equal(groups(props).flat().find((row) => row.id === "order").disabled, true);
});

test("template submenu geometry flips at the viewport edge and clamps vertically", () => {
  const source = readFileSync("src/components/chart/chartContextMenuModel.ts", "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Math });
  const position = module.exports.chartTemplateSubmenuPosition;
  assert.equal(typeof position, "function");
  const viewport = { left: 0, top: 0, right: 800, bottom: 600 };
  const normal = position({ left: 100, right: 458, top: 50 }, { top: 200 }, viewport);
  assert.equal(normal.left, 358);
  assert.equal(normal.top, 150);
  const flipped = position({ left: 430, right: 788, top: 50 }, { top: 590 }, viewport);
  assert.equal(flipped.left, -84);
  assert.equal(flipped.top, 498);
});

test("checked time lock unlocks instead of moving to a different or missing candle", () => {
  const groups = loadMenuGroups();
  let lockedTime = 100;
  const props = { state: { visible: true, x: 0, y: 0, price: 1, time: 200, lockTime: 200 }, symbol: "BINANCE:BTCUSDT", candles: [], onLockTime: (value) => { lockedTime = value; }, onClose() {}, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right", timeLockActive: true };
  let item = groups(props).flat().find((row) => row.id === "lock");
  assert.equal(item.checked, true);
  assert.equal(item.disabled, false);
  item.action();
  assert.equal(lockedTime, null, "clicking a checked lock must unlock, not move it to a new candle");
  lockedTime = 100;
  item = groups({ ...props, state: { ...props.state, lockTime: 100 } }).flat().find((row) => row.id === "lock");
  item.action();
  assert.equal(lockedTime, null, "the same candle must also unlock");
  lockedTime = 100;
  item = groups({ ...props, state: { ...props.state, lockTime: undefined } }).flat().find((row) => row.id === "lock");
  assert.equal(item.disabled, false, "unlock is available even where no candle is hit");
  item.action();
  assert.equal(lockedTime, null);
  item = groups({ ...props, timeLockActive: false }).flat().find((row) => row.id === "lock");
  item.action();
  assert.equal(lockedTime, 200, "after unlock a later click locks the newly targeted candle");
});

test("unmounting the locked line releases listeners and restores native vertical options", () => {
  const file = "src/components/chart/ChartLockedTimeLine.tsx";
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  let effect;
  let disconnected = false;
  let renderUnsubscribed = false;
  let rangeUnsubscribed = false;
  let rangeListener;
  const writes = [];
  const install = loadController();
  const scale = {
    width: () => 300, height: () => 24, timeToCoordinate: () => 30,
    subscribeVisibleLogicalRangeChange: (listener) => { rangeListener = listener; },
    unsubscribeVisibleLogicalRangeChange: (listener) => { assert.equal(listener, rangeListener); rangeUnsubscribed = true; },
  };
  const chart = {
    options: () => ({ crosshair: { vertLine: { visible: true, labelVisible: true } } }),
    timeScale: () => scale,
    applyOptions: (options) => writes.push(options),
  };
  class FakeResizeObserver { observe() {} disconnect() { disconnected = true; } }
  const requireStub = (id) => {
    if (id === "react") return { useLayoutEffect: (fn) => { effect = fn; }, useState: () => [null, () => {}] };
    if (id === "react/jsx-runtime") return { jsx: () => null, jsxs: () => null };
    if (id.endsWith("chartTimeLock")) return { installChartTimeLock: install };
    if (id.endsWith("chartPriceScaleSide")) return { chartPriceScaleRawWidth: () => 0 };
    if (id.endsWith("chartRenderSync")) return { subscribeChartRender: () => () => { renderUnsubscribed = true; } };
    return {};
  };
  runInNewContext(code, { module, exports: module.exports, require: requireStub, ResizeObserver: FakeResizeObserver, cancelAnimationFrame() {}, requestAnimationFrame() {} });
  module.exports.ChartLockedTimeLine({ chart, container: {}, time: 100, timeframe: "1D", language: "zh", theme: "light" });
  const cleanup = effect();
  assert.equal(writes[0].crosshair.vertLine.visible, false);
  cleanup();
  assert.equal(rangeUnsubscribed, true);
  assert.equal(renderUnsubscribed, true);
  assert.equal(disconnected, true);
  assert.equal(writes.at(-1).crosshair.vertLine.visible, true);
  assert.equal(writes.at(-1).crosshair.vertLine.labelVisible, true);
  assert.equal("horzLine" in writes.at(-1).crosshair, false);
});
