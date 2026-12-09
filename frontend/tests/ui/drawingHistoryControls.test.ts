import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { ComponentType } from "react";
import { drawingCommandManager } from "../../src/components/chart/drawing/history/CommandManager";

require("../support/installDom.js");

type TestModule = { exports: unknown; _compile: (source: string, filename: string) => void };
type ModuleApi = {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  _resolveFilename: (request: string, parent: unknown, isMain: boolean, options?: unknown) => string;
};
type ExtensionHook = (module: TestModule, filename: string) => void;

function loadDrawingHistoryControlsRuntime() {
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

    const labels: Record<string, string> = {
      "toolbar.undo": "Undo",
      "toolbar.undoShortcut": "Undo",
      "toolbar.redo": "Redo",
      "toolbar.redoShortcut": "Redo",
    };
    const moduleMocks = new Map<string, unknown>([
      ["@/components/chart/drawing/history/CommandManager", { drawingCommandManager }],
      ["@/hooks/useI18n", { useI18n: () => ({ language: "en", t: (key: string) => labels[key] ?? key }) }],
      ["@/utils/cn", { cn: (...values: unknown[]) => values.filter(Boolean).join(" ") }],
    ]);
    const loadModule = originalLoad.bind(moduleApi);
    moduleApi._load = (request, parent, isMain) => moduleMocks.has(request)
      ? moduleMocks.get(request)
      : loadModule(request, parent, isMain);

    const React = require("react") as typeof import("react");
    const testingLibrary = require("@testing-library/react") as typeof import("@testing-library/react");
    const componentModule = require(path.join(frontendRoot, "src", "components", "toolbar", "DrawingHistoryControls.tsx")) as {
      DrawingHistoryControls: ComponentType;
    };
    return {
      React,
      act: testingLibrary.act,
      cleanup: testingLibrary.cleanup,
      fireEvent: testingLibrary.fireEvent,
      render: testingLibrary.render,
      screen: testingLibrary.screen,
      DrawingHistoryControls: componentModule.DrawingHistoryControls,
    };
  } finally {
    moduleApi._load = originalLoad;
    moduleApi._resolveFilename = originalResolveFilename;
    if (hadOriginalTsxExtension) extensions[".tsx"] = originalTsxExtension;
    else delete extensions[".tsx"];
    if (hadOriginalTsExtension) extensions[".ts"] = originalTsExtension;
    else delete extensions[".ts"];
  }
}

const runtime = loadDrawingHistoryControlsRuntime();

const command = {
  label: "test",
  execute: () => undefined,
  undo: () => undefined,
};

beforeEach(() => drawingCommandManager.clear());
afterEach(() => {
  runtime.cleanup();
  drawingCommandManager.clear();
});

test("DrawingHistoryControls tracks disabled state as undo and redo history changes", () => {
  const { React, act, fireEvent, render, screen, DrawingHistoryControls } = runtime;
  render(React.createElement(DrawingHistoryControls));
  const undo = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
  const redo = screen.getByRole("button", { name: "Redo" }) as HTMLButtonElement;
  assert.equal(undo.disabled, true);
  assert.equal(redo.disabled, true);

  act(() => drawingCommandManager.execute(command));
  assert.equal(undo.disabled, false);
  assert.equal(redo.disabled, true);

  fireEvent.click(undo);
  assert.equal(undo.disabled, true);
  assert.equal(redo.disabled, false);

  fireEvent.click(redo);
  assert.equal(undo.disabled, false);
  assert.equal(redo.disabled, true);
});
