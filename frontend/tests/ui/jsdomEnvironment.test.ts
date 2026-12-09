import assert from "node:assert/strict";
import { test } from "node:test";

import { JSDOM } from "jsdom";

/**
 * Proves the DOM test environment itself works.
 *
 * The repository had no jsdom and no Testing Library, so React effects could not
 * be executed in tests at all - every effect-level defect could only be covered by
 * source assertions, which lock structure but prove no behaviour.
 *
 * This file is the gate for that capability. If it fails, every effect-level test
 * written on top of it is meaningless, so it fails loudly and first.
 */

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});

const globals = globalThis as unknown as Record<string, unknown>;
const win = dom.window as unknown as Record<string, unknown>;
type RafFn = ((callback: FrameRequestCallback) => number) | undefined;
const raf = win.requestAnimationFrame as RafFn;
const caf = win.cancelAnimationFrame as ((handle: number) => void) | undefined;

/**
 * Assign through defineProperty: Node 24 ships its own `navigator` on
 * globalThis with a getter and no setter, so plain assignment throws
 * "Cannot set property navigator of #<Object> which has only a getter".
 */
function define(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

define("window", dom.window);
define("document", dom.window.document);
define("navigator", dom.window.navigator);
define("HTMLElement", dom.window.HTMLElement);
define("Node", dom.window.Node);
define("Event", dom.window.Event);
define("MouseEvent", dom.window.MouseEvent);
define("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
define("requestAnimationFrame", raf ? raf.bind(dom.window) : undefined);
define("cancelAnimationFrame", caf ? caf.bind(dom.window) : undefined);
// React 19 requires this flag to treat renders as act()-aware outside a browser.
define("IS_REACT_ACT_ENVIRONMENT", true);
void globals;

test("node:test can render a React tree into jsdom", async () => {
  const { createElement } = await import("react");
  const { render } = await import("@testing-library/react");

  const view = render(createElement("div", null, "rendered"));

  assert.ok(view.container.textContent?.includes("rendered"));
  view.unmount();
});

test("unmounting runs effect cleanup", async () => {
  const { createElement, useEffect } = await import("react");
  const { render } = await import("@testing-library/react");

  const seen: string[] = [];
  function Probe() {
    useEffect(() => {
      seen.push("mount");
      return () => {
        seen.push("cleanup");
      };
    }, []);
    return createElement("div", null, "probe");
  }

  const view = render(createElement(Probe));
  assert.deepEqual(seen, ["mount"], "the effect must run on mount");

  view.unmount();
  assert.deepEqual(
    seen,
    ["mount", "cleanup"],
    "unmount must run the effect cleanup - this is the capability the repository was missing",
  );
});

test("re-rendering with changed props re-runs a dependent effect", async () => {
  const { createElement, useEffect } = await import("react");
  const { render } = await import("@testing-library/react");

  const seen: string[] = [];
  function Probe({ dep }: { dep: string }) {
    useEffect(() => {
      seen.push(`run:${dep}`);
      return () => {
        seen.push(`cleanup:${dep}`);
      };
    }, [dep]);
    return createElement("div", null, dep);
  }

  const view = render(createElement(Probe, { dep: "a" }));
  assert.deepEqual(seen, ["run:a"]);

  // A dependency change must produce cleanup-then-run, which is exactly the
  // sequence the alert-engine defect depended on and could not be observed before.
  view.rerender(createElement(Probe, { dep: "b" }));
  assert.deepEqual(seen, ["run:a", "cleanup:a", "run:b"]);

  view.unmount();
});