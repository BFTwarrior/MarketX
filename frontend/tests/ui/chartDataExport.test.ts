import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentType } from "react";
import {
  DEFAULT_CHART_EXPORT_FORMAT,
  buildChartDataCsv,
  formatExportInterval,
  moveChartExportFormatHighlight,
} from "../../src/components/toolbar/chartDataExportModel";

require("../support/installDom.js");

const candles = [{ time: 86400, open: 1, high: 3, low: 0, close: 2, volume: 42 }];

test("chart export defaults to the reference UNIX timestamp mode", () => {
  assert.equal(DEFAULT_CHART_EXPORT_FORMAT, "unix");
  assert.equal(buildChartDataCsv(candles, DEFAULT_CHART_EXPORT_FORMAT), "time,open,high,low,close,volume\n86400,1,3,0,2,42");
});

test("ISO export uses UTC and preserves OHLCV values", () => {
  assert.equal(buildChartDataCsv(candles, "iso"), "time,open,high,low,close,volume\n1970-01-02T00:00:00.000Z,1,3,0,2,42");
});

test("empty chart export keeps the CSV header", () => {
  assert.equal(buildChartDataCsv([], "unix"), "time,open,high,low,close,volume");
});

test("chart selector formats the current interval rather than a layout snapshot", () => {
  assert.equal(formatExportInterval("1D"), "D");
  assert.equal(formatExportInterval("15m"), "15");
  assert.equal(formatExportInterval("1h"), "60");
});

test("export format highlight movement clamps at both listbox boundaries", () => {
  assert.equal(moveChartExportFormatHighlight("unix", "down"), "unix");
  assert.equal(moveChartExportFormatHighlight("unix", "up"), "iso");
  assert.equal(moveChartExportFormatHighlight("iso", "up"), "iso");
  assert.equal(moveChartExportFormatHighlight("iso", "down"), "unix");
});

type ExportDialogRuntime = {
  React: typeof import("react");
  render: typeof import("@testing-library/react")["render"];
  fireEvent: typeof import("@testing-library/react")["fireEvent"];
  screen: typeof import("@testing-library/react")["screen"];
  ChartDataExportDialog: ComponentType<{ onClose: () => void }>;
};

type TestModule = { exports: unknown; _compile: (source: string, filename: string) => void };
type ModuleApi = {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  _resolveFilename: (request: string, parent: unknown, isMain: boolean, options?: unknown) => string;
};
type ExtensionHook = (module: TestModule, filename: string) => void;

function captureNodeModuleHooks() {
  const moduleApi = require("node:module") as ModuleApi;
  const extensions = require.extensions as Record<string, ExtensionHook | undefined>;
  return {
    moduleApi,
    load: moduleApi._load,
    resolveFilename: moduleApi._resolveFilename,
    extensions,
    hasTsxExtension: Object.prototype.hasOwnProperty.call(extensions, ".tsx"),
    tsxExtension: extensions[".tsx"],
    hasCssExtension: Object.prototype.hasOwnProperty.call(extensions, ".css"),
    cssExtension: extensions[".css"],
  };
}

function loadExportDialogRuntime(): ExportDialogRuntime {
  const fs = require("node:fs") as typeof import("node:fs");
  const path = require("node:path") as typeof import("node:path");
  const ts = require("typescript") as typeof import("typescript");
  const moduleApi = require("node:module") as ModuleApi;
  const extensions = require.extensions as Record<string, ExtensionHook | undefined>;
  const originalLoad = moduleApi._load;
  const originalResolveFilename = moduleApi._resolveFilename;
  const hadOriginalTsxExtension = Object.prototype.hasOwnProperty.call(extensions, ".tsx");
  const originalTsxExtension = extensions[".tsx"];
  const hadOriginalTsExtension = Object.prototype.hasOwnProperty.call(extensions, ".ts");
  const originalTsExtension = extensions[".ts"];
  const hadOriginalCssExtension = Object.prototype.hasOwnProperty.call(extensions, ".css");
  const originalCssExtension = extensions[".css"];

  try {
    const frontendRoot = path.resolve(__dirname, "../../..");
    const resolveFilename = originalResolveFilename.bind(moduleApi);
    moduleApi._resolveFilename = (request, parent, isMain, options) => resolveFilename(
      request.startsWith("@/") ? path.join(frontendRoot, "src", request.slice(2)) : request,
      parent,
      isMain,
      options,
    );

    extensions[".tsx"] = (module, filename) => {
      const source = fs.readFileSync(filename, "utf8");
      const output = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText;
      module._compile(output, filename);
    };
    extensions[".ts"] = (module, filename) => {
      const source = fs.readFileSync(filename, "utf8");
      const output = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText;
      module._compile(output, filename);
    };
    extensions[".css"] = (module) => {
      module.exports = new Proxy({}, {
        get: (_target, property) => typeof property === "string" ? property : undefined,
      });
    };

    const { atom } = require("jotai") as typeof import("jotai");
    const moduleMocks = new Map<string, unknown>([
      ["@/hooks/useI18n", { useI18n: () => ({ language: "en", t: (key: string) => key === "common.close" ? "Close" : key }) }],
      ["@/store/chartStore", {
        candlesAtom: atom<unknown[]>([]),
        symbolAtom: atom("BTCUSDT"),
        timeframeAtom: atom("1D"),
      }],
      ["@/services/exporters", { download: () => undefined }],
      ["@/utils/cn", { cn: (...values: unknown[]) => values.filter(Boolean).join(" ") }],
      ["lucide-react", { X: () => null }],
    ]);
    const loadModule = originalLoad.bind(moduleApi);
    moduleApi._load = (request, parent, isMain) => moduleMocks.has(request)
      ? moduleMocks.get(request)
      : loadModule(request, parent, isMain);

    const React = require("react") as typeof import("react");
    const testingLibrary = require("@testing-library/react") as typeof import("@testing-library/react");
    const componentModule = require(path.join(frontendRoot, "src", "components", "toolbar", "ChartDataExportDialog.tsx")) as {
      ChartDataExportDialog: ComponentType<{ onClose: () => void }>;
    };
    return {
      React,
      render: testingLibrary.render,
      fireEvent: testingLibrary.fireEvent,
      screen: testingLibrary.screen,
      ChartDataExportDialog: componentModule.ChartDataExportDialog,
    };
  } finally {
    // Restore the exact hooks so this isolated loader cannot leak into other tests.
    moduleApi._load = originalLoad;
    moduleApi._resolveFilename = originalResolveFilename;
    if (hadOriginalTsxExtension) extensions[".tsx"] = originalTsxExtension;
    else delete extensions[".tsx"];
    if (hadOriginalTsExtension) extensions[".ts"] = originalTsExtension;
    else delete extensions[".ts"];
    if (hadOriginalCssExtension) extensions[".css"] = originalCssExtension;
    else delete extensions[".css"];
  }
}

const nodeModuleHooksBeforeRuntimeLoad = captureNodeModuleHooks();
const dialogRuntime = loadExportDialogRuntime();

test("export dialog runtime loader restores Node module hooks", () => {
  const restoredHooks = captureNodeModuleHooks();
  assert.strictEqual(restoredHooks.moduleApi._load, nodeModuleHooksBeforeRuntimeLoad.load);
  assert.strictEqual(restoredHooks.moduleApi._resolveFilename, nodeModuleHooksBeforeRuntimeLoad.resolveFilename);
  assert.strictEqual(restoredHooks.extensions, nodeModuleHooksBeforeRuntimeLoad.extensions);

  for (const [extension, wasPresent, originalHook] of [
    [".tsx", nodeModuleHooksBeforeRuntimeLoad.hasTsxExtension, nodeModuleHooksBeforeRuntimeLoad.tsxExtension],
    [".css", nodeModuleHooksBeforeRuntimeLoad.hasCssExtension, nodeModuleHooksBeforeRuntimeLoad.cssExtension],
  ] as const) {
    const isPresent = Object.prototype.hasOwnProperty.call(restoredHooks.extensions, extension);
    assert.equal(isPresent, wasPresent, `${extension} hook presence must be restored`);
    if (wasPresent) assert.strictEqual(restoredHooks.extensions[extension], originalHook);
  }
});

test("ArrowDown opens the format listbox and moves focus without committing", () => {
  const { React, render, fireEvent, screen, ChartDataExportDialog } = dialogRuntime;
  const view = render(React.createElement(ChartDataExportDialog, { onClose: () => undefined }));
  try {
    const formatField = screen.getByRole("button", { name: "Time format (UTC)" });
    formatField.focus();
    fireEvent.keyDown(formatField, { key: "ArrowDown" });

    const listbox = screen.getByRole("listbox");
    assert.ok(document.activeElement === listbox, "opening with ArrowDown must move focus into the listbox");
    assert.equal(formatField.textContent?.trim(), "UNIX timestamp");
    assert.equal(screen.getByRole("option", { selected: true }).textContent?.trim(), "UNIX timestamp");
  } finally {
    view.unmount();
  }
});

test("arrow keys draft a clamped highlight and Enter commits the export format", () => {
  const { React, render, fireEvent, screen, ChartDataExportDialog } = dialogRuntime;
  const view = render(React.createElement(ChartDataExportDialog, { onClose: () => undefined }));
  try {
    const formatField = screen.getByRole("button", { name: "Time format (UTC)" });
    formatField.focus();
    fireEvent.keyDown(formatField, { key: "ArrowDown" });
    const listbox = screen.getByRole("listbox");
    const selectedOption = () => screen.getByRole("option", { selected: true });
    const press = (key: string) => fireEvent.keyDown(document.activeElement as HTMLElement, { key });

    press("ArrowDown");
    assert.equal(selectedOption().textContent?.trim(), "UNIX timestamp");
    press("ArrowUp");
    assert.equal(selectedOption().textContent?.trim(), "ISO time");
    assert.equal(formatField.textContent?.trim(), "UNIX timestamp");
    press("ArrowUp");
    assert.equal(selectedOption().textContent?.trim(), "ISO time");
    press("ArrowDown");
    assert.equal(selectedOption().textContent?.trim(), "UNIX timestamp");
    press("ArrowDown");
    assert.equal(selectedOption().textContent?.trim(), "UNIX timestamp");
    press("ArrowUp");
    press("Enter");

    assert.equal(screen.queryByRole("listbox"), null);
    assert.equal(formatField.textContent?.trim(), "ISO time");
    assert.ok(document.activeElement === formatField, "committing the format must return focus to its field");
    assert.ok(listbox);
  } finally {
    view.unmount();
  }
});

test("Escape from the expanded format listbox closes the whole dialog through its shared lifecycle", () => {
  const { React, render, fireEvent, screen, ChartDataExportDialog } = dialogRuntime;
  function DialogHost() {
    const [open, setOpen] = React.useState(true);
    return open ? React.createElement(ChartDataExportDialog, { onClose: () => setOpen(false) }) : null;
  }

  const view = render(React.createElement(DialogHost));
  try {
    const formatField = screen.getByRole("button", { name: "Time format (UTC)" });
    formatField.focus();
    fireEvent.keyDown(formatField, { key: "ArrowDown" });
    const listbox = screen.getByRole("listbox");
    fireEvent.keyDown(listbox, { key: "Escape" });

    assert.equal(screen.queryByRole("dialog"), null);
  } finally {
    view.unmount();
  }
});
