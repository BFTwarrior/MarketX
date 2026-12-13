import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ts from "@typescript/typescript6";

const nodeRequire = createRequire(import.meta.url);

function loadModule(file, resolve) {
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, require: resolve, document, window, requestAnimationFrame, cancelAnimationFrame, console });
  return module.exports;
}

test("template submenu opens on hover and keyboard, and its save item cannot act", async () => {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
  const saved = Object.fromEntries(["window", "document", "navigator", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, "window", { configurable: true, value: dom.window });
  Object.defineProperty(globalThis, "document", { configurable: true, value: dom.window.document });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: () => 1 });
  Object.defineProperty(globalThis, "cancelAnimationFrame", { configurable: true, value: () => {} });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  const model = loadModule("src/components/chart/chartContextMenuModel.ts", () => ({}));
  const Popup = React.forwardRef(({ children, dragLabel, showDragHandle, clampToBounds, onDismiss, ...props }, ref) => React.createElement("div", { ...props, ref, "data-clamps": String(clampToBounds) }, children));
  const Icon = () => React.createElement("span");
  const requireStub = (id) => {
    if (id === "react" || id === "react/jsx-runtime" || id === "react-dom") return nodeRequire(id);
    if (id === "lucide-react") return { Check: Icon, ChevronRight: Icon };
    if (id === "jotai") return { useAtomValue: () => [], useSetAtom: () => () => {} };
    if (id.endsWith("useI18n")) return { useI18n: () => ({ t: (key) => key === "chartParity.templateSaveAs" ? "保存为…" : key }) };
    if (id.endsWith("useDrawingBulkActions")) return { useDrawingBulkActions: () => ({ drawings: [], remove() {} }) };
    if (id.endsWith("replayClientStore")) return { useReplayClientProjection: () => ({ snapshot: null }) };
    if (id.endsWith("symbols")) return { getMarketSymbol: () => ({ pricePrecision: 2 }) };
    if (id.endsWith("format")) return { fmtPrice: String };
    if (id.endsWith("chartContextMenuModel")) return model;
    if (id.endsWith("ChartPopupSurface")) return { ChartPopupSurface: Popup };
    if (id.endsWith("ChartContextSeriesIcon")) return { ChartContextSeriesIcon: Icon };
    if (id.endsWith("ReferenceChartIcon")) return { ReferenceChartIcon: Icon };
    if (id.endsWith("useFloatingSurface")) return { useFloatingSurface: () => ({ surfaceRef: React.useRef(null), layout: { x: 100, y: 50, maxWidth: 784, maxHeight: 584 } }) };
    if (id.endsWith("viewport")) return { getViewportRect: () => ({ left: 0, top: 0, right: 800, bottom: 600 }) };
    return {};
  };
  const { ChartContextMenu } = loadModule("src/components/chart/ChartContextMenu.tsx", requireStub);
  const props = { state: { visible: true, x: 100, y: 50, price: 1, time: 1 }, symbol: "BINANCE:BTCUSDT", candles: [], onLockTime() {}, onClose() { throw new Error("submenu must not close its parent"); }, onTable() {}, onHide() {}, onAxis() {}, axisSide: "right", timeLockActive: false, canManageDrawings: false };
  const root = createRoot(document.getElementById("root"));
  try {
    await act(() => root.render(React.createElement(ChartContextMenu, props)));
    const popup = document.querySelector("[data-plot-context-menu]");
    // Only useFloatingSurface positions the popup. Scaling the measured element
    // or also applying a drag offset makes bottom-edge clicks jump or clip.
    assert.equal(popup.dataset.clamps, "false");
    assert.equal(popup.style.width, "max-content");
    assert.equal(popup.classList.contains("context-menu-pop"), false);
    const actions = [...popup.querySelectorAll("[data-chart-menu-action]")];
    assert.deepEqual(actions.map(button => button.dataset.chartMenuAction), [
      "reset", "copy", "paste", "alert", "sell", "buy", "order", "lock", "table", "objects", "template", "settings",
    ]);
    assert.equal(popup.querySelectorAll('[role="separator"]').length, 5);
    for (const button of actions) {
      const id = button.dataset.chartMenuAction;
      const shortcut = model.CHART_MENU_SHORTCUTS[id];
      if (shortcut) assert.ok(button.textContent.endsWith(shortcut));
      if (["sell", "buy", "order"].includes(id)) assert.equal(button.disabled, true);
    }
    const parent = document.querySelector('[data-chart-menu-action="template"]');
    popup.getBoundingClientRect = () => ({ left: 100, right: 458, top: 50, bottom: 500 });
    parent.getBoundingClientRect = () => ({ left: 100, right: 458, top: 200, bottom: 232 });
    assert.equal(parent.disabled, false);
    await act(() => parent.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true })));
    let submenu = document.querySelector("[data-chart-template-submenu]");
    assert.ok(submenu);
    assert.equal(parent.getAttribute("aria-expanded"), "true");
    assert.equal(submenu.style.left, "358px");
    assert.equal(submenu.style.top, "150px");
    assert.equal(submenu.querySelector("button").textContent, "保存为…");
    assert.equal(submenu.querySelector("button").disabled, true);
    await act(() => parent.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true, relatedTarget: submenu })));
    assert.ok(document.querySelector("[data-chart-template-submenu]"), "moving into the submenu keeps it open");
    await act(() => window.dispatchEvent(new window.Event("resize")));
    assert.equal(document.querySelector("[data-chart-template-submenu]"), null);
    await act(() => parent.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    await act(() => parent.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    assert.equal(document.querySelector("[data-chart-template-submenu]"), null);
    await act(() => parent.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    assert.ok(document.querySelector("[data-chart-template-submenu]"));
    await act(() => parent.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    assert.equal(document.querySelector("[data-chart-template-submenu]"), null);
    await act(() => parent.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    submenu = document.querySelector("[data-chart-template-submenu]");
    assert.ok(submenu);
    await act(() => submenu.querySelector("button").click());
    assert.ok(document.querySelector("[data-chart-template-submenu]"));
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
