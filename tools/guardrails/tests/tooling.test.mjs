import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import { inspectTool } from "../tooling.mjs";

const policy = JSON.parse(readFileSync(new URL("../config.json", import.meta.url))).lineCount;
const sample = "const data = 1;\n".repeat(801);
const path = "tools/agent-skills/scripts/large.js";
const hash = createHash("sha1").update("blob " + Buffer.byteLength(sample) + "\0" + sample).digest("hex");
const pinned = new Map([[path, hash]]);

test("only the exact vendored script is outside first-party tool limits", () => {
  assert.deepEqual(inspectTool(path, sample, policy, pinned), []);
  const edited = inspectTool(path, sample + "\n", policy, pinned);
  assert.ok(edited.some(issue => issue.code === "vendor-drift" && issue.severity === "error"));
  assert.ok(edited.some(issue => issue.code === "line-hard"));
  for (const copy of ["tools/agent-skills/added.js", "tools/guardrails/large.mjs", "tools/added.py"]) {
    assert.ok(inspectTool(copy, sample, policy, pinned).some(issue => issue.code === "line-hard"));
  }
});

test("a tool subdirectory cannot hide a target warning or an overlong function", () => {
  const body = "function run() {\n" + "  work();\n".repeat(410) + "}\n";
  const issues = inspectTool("tools/new/check.mjs", body, policy, pinned);
  assert.ok(issues.some(issue => issue.code === "function-hard"));
  assert.ok(issues.some(issue => issue.code === "line-target"));
});
