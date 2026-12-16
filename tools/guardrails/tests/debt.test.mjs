import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sha256 } from "../graph.mjs";

test("every retained source registration matches a file in this checkout", () => {
  const baseline = JSON.parse(readFileSync(new URL("../legacy-baseline.json", import.meta.url)));
  const stale = baseline.entries.filter(({ path, sha256: expected }) =>
    sha256(readFileSync(new URL("../../../" + path, import.meta.url))) !== expected);
  assert.deepEqual(stale.map(item => item.path), []);
});

test("CI runs the production build and both default test suites", () => {
  const workflow = readFileSync(new URL("../../../.github/workflows/guardrails.yml", import.meta.url), "utf8");
  assert.match(workflow, /run: npm --prefix frontend run build/);
  assert.match(workflow, /run: npm --prefix frontend test/);
});

test("the Node reporter blocks new skips, changed reasons and duplicate registrations", async () => {
  const { skipAudit } = await import("../verifiedReporter.mjs");
  const verify = skipAudit();
  const original = {
    file: "tests/dev/runtime.test.mjs",
    name: "launcher refuses production mode and invalid configuration",
    skip: "Retired dev-server.mjs is absent",
  };
  assert.throws(() => verify({ ...original, skip: "unrelated" }), /Unexpected/);
  assert.throws(() => verify({ ...original, todo: true }), /Unexpected/);
  verify(original);
  assert.throws(() => verify(original), /Unexpected/);
});
