import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// HOOK-001. The mounted hook test covers pointer dispatch, a changed callback
// and unmount. These checks also enforce the handler boundary and cleanup.
const path = "src/components/chart/drawing/interaction/";
const hook = readFileSync(path + "useCreationPointerSession.ts", "utf8");
const handlers = readFileSync(path + "creationPointerHandlers.ts", "utf8");

test("text placement uses the live callback passed to the creation runtime", () => {
  assert.match(hook, /createCreationPointerRuntime\(options, canvas, onTextPlaceRef\)/);
  assert.match(handlers, /runtime\.onTextPlaceRef\.current\?\.\(state\.activeTool, point, state\.drawColor\)/);
  assert.doesNotMatch(handlers, /\bonTextPlace\??\.?\(/);
});

test("the text callback is refreshed after each commit", () => {
  assert.match(hook, /const onTextPlaceRef = useRef\(options\.onTextPlace\)/);
  assert.match(hook, /useEffect\(\(\) => \{\s*onTextPlaceRef\.current = options\.onTextPlace;\s*\}\);/);
});

test("every document pointer listener is released with the same capture setting", () => {
  for (const name of ["Down", "Move", "Up", "Cancel"]) {
    const args = '("pointer' + name.toLowerCase() + '", handlers.handle' + name + ', true)';
    assert.ok(hook.includes("document.addEventListener" + args), name);
    assert.ok(hook.includes("document.removeEventListener" + args), name);
  }
});
