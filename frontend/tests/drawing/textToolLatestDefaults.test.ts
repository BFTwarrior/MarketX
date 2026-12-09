import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

/**
 * HOOK-001 — a text drawing created after the user changes the text tool's
 * default style must use the current defaults, not the ones captured when the
 * chart mounted.
 *
 * Why this is a source assertion rather than a rendered test: the bug lives in
 * React closure semantics. `useCreationPointerSession` attaches its pointer
 * listeners inside an effect with an empty dependency list, so every handler it
 * registers closes over the props as they were on the very first render. This
 * repository has no DOM or React test renderer (no jsdom, no Testing Library),
 * so there is no way to mount the hook and fire a pointer event. The closure
 * shape is therefore asserted directly, which is the same approach the files in
 * `tests/architecture/` already take.
 */

const SOURCE = "src/components/chart/drawing/interaction/useCreationPointerSession.ts";

function readSource(): string {
  return readFileSync(SOURCE, "utf8");
}

test("the text placement call goes through a ref, not the frozen prop", () => {
  const source = readSource();
  // The listener must read the callback from the ref at call time.
  assert.match(source, /onTextPlaceRef\.current\?\.\(\s*current\.activeTool/);
  // A direct call would re-introduce the mount-time capture: `onTextPlace` is a
  // destructured prop, so inside the empty-dependency effect it never updates.
  assert.doesNotMatch(source, /(^|[^.\w])onTextPlace\?\.\(/);
});

test("the ref is refreshed on every render", () => {
  const source = readSource();
  // Assigning inside an effect without a dependency list keeps the ref pointing
  // at the callback from the latest committed render. It must not be assigned
  // once at creation time, which would freeze it exactly like the prop was.
  assert.match(source, /const onTextPlaceRef = useRef\(onTextPlace\)/);
  assert.match(source, /onTextPlaceRef\.current = onTextPlace;/);
});

test("the pointer listeners stay attached across renders", () => {
  const source = readSource();
  // The fix must not be "add onTextPlace to the effect dependencies": that would
  // detach and re-attach document-level listeners on every defaults change, and
  // the effect's own comment explains why the empty list is deliberate. Keeping
  // it empty is what makes the ref necessary.
  assert.match(source, /\/\/ eslint-disable-next-line react-hooks\/exhaustive-deps\s*\n\s*\}, \[\]\);/);
});
