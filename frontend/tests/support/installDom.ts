import { JSDOM } from "jsdom";

/**
 * Installs a jsdom DOM on globalThis so React can render in `node:test`.
 *
 * Import this module FIRST in any test that needs a DOM:
 *
 *   import "../support/installDom.js";
 *
 * ES module imports are hoisted and evaluated in order, so the first import runs
 * before anything else in the file. That ordering is the whole point: the module
 * that renders React must not be evaluated before `document` exists.
 *
 * Keeping the trap in one place matters - every DOM test hits it, and Node 24
 * makes plain assignment to `navigator` throw because it defines a getter only.
 */

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});

/**
 * Define a global through defineProperty.
 *
 * Node 24 ships `navigator` on globalThis as a getter with no setter, so plain
 * assignment throws "Cannot set property navigator of #<Object> which has only a
 * getter". Using defineProperty for every global keeps the trap handled once.
 */
function define(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

const win = dom.window as unknown as Record<string, unknown>;
type RafFn = ((callback: FrameRequestCallback) => number) | undefined;
const raf = win.requestAnimationFrame as RafFn;
const caf = win.cancelAnimationFrame as ((handle: number) => void) | undefined;

define("window", dom.window);
define("document", dom.window.document);
define("navigator", dom.window.navigator);
define("location", dom.window.location);
define("localStorage", dom.window.localStorage);
define("sessionStorage", dom.window.sessionStorage);
define("HTMLElement", dom.window.HTMLElement);
define("Element", dom.window.Element);
define("Node", dom.window.Node);
define("Event", dom.window.Event);
define("CustomEvent", dom.window.CustomEvent);
define("MouseEvent", dom.window.MouseEvent);
define("KeyboardEvent", dom.window.KeyboardEvent);
define("StorageEvent", dom.window.StorageEvent);
define("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
define("requestAnimationFrame", raf ? raf.bind(dom.window) : undefined);
define("cancelAnimationFrame", caf ? caf.bind(dom.window) : undefined);

// React 19 treats renders as act()-aware only when this flag is set; without it
// effects do not flush synchronously and assertions race the scheduler.
define("IS_REACT_ACT_ENVIRONMENT", true);

/** The window this DOM installed, for tests that need to dispatch real events. */
export const jsdomWindow = dom.window;
