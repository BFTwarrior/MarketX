import test from "node:test";
import assert from "node:assert/strict";
import { duplicateScanPaths, previewExclusions } from "../revision.mjs";

test("only Git-ignored, untracked files in the private preview root stay local", () => {
  const local = "frontend/src/local-preview/agentViewport.test.ts";
  const tracked = "frontend/src/local-preview/tracked.ts";
  const product = "frontend/src/watchlist/local-preview/view.ts";
  const other = "frontend/src/local-preview-extra/view.ts";
  const ignored = [local, product, other];
  const files = [...ignored, tracked, "frontend/src/local-preview/new.ts"];
  assert.deepEqual([...previewExclusions(files, ignored)], [local]);
  assert.equal(previewExclusions(files, []).size, 0);
});

test("duplicate checks scan tracked siblings without interpreting private names as patterns", () => {
  const ignored = ["frontend/src/local-preview/[demo] file.ts", "frontend/src/local-preview/?.ts"];
  const tracked = "frontend/src/local-preview/nested/[demo] file.ts";
  const source = ["frontend/src/app/chart.ts", "frontend/src/app/grid.ts", "frontend/tests/view.ts",
    "crates/example/src/main.rs", tracked, ...ignored];
  const excluded = previewExclusions(source, ignored);
  const targets = duplicateScanPaths(source.filter(path => !excluded.has(path)));
  assert.deepEqual(targets, ["frontend/src/app", "frontend/tests", "crates", tracked]);
});
