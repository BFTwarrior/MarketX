import { functionIssues, shingles, similarity } from "../revision.mjs";
import { graphMismatches, uniqueHashes } from "../graph.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inspectSourceFile } from "../rules.mjs";

const read = path => readFileSync(new URL("../../../" + path, import.meta.url), "utf8");
const config = JSON.parse(read("tools/guardrails/config.json"));

test("no directory, suffix or fake test exempts handwritten logic", () => {
  const logic = "export function calculate() { return 1; }\n" + "\n".repeat(800);
  for (const path of ["data/a.ts", "i18n/messages.ts", "locales/en.ts", "constants/a.ts",
    "generated/a.generated.ts", "migrations/a.ts", "tests/a.test.ts"]) {
    assert.ok(inspectSourceFile("frontend/src/" + path, logic, config)
      .some(item => item.code === "line-hard"), path);
  }
});

test("both frontend entries load global styles in cascade order", () => {
  for (const entry of ["main.tsx", "app/layout.tsx"]) {
    const imports = [...read("frontend/src/" + entry).matchAll(/import ["'](?:\.\/)(?:app\/)?([\w]+\.css)["']/g)];
    assert.deepEqual(imports.map(match => match[1]), ["globals.css", "terminalControls.css", "responsiveDialogs.css"]);
  }
});

test("the function ceiling catches new code and duplicate copies", () => {
  const body = "  work();\n".repeat(119);
  const js = "function view(){\n" + body + "}";
  const rs = "fn view(){\n" + body + "}";
  for (const [path, source] of [["a.tsx", js], ["lib.rs", rs]]) {
    const check = (current, previous) => functionIssues(path, current, previous, config.lineCount);
    assert.equal(check(source, "")[0].severity, "error");
    assert.equal(check(source, source)[0].code, "function-existing");
    assert.equal(check(source + "\n" + source, source)[1].severity, "error");
    assert.equal(check(source.replace("  work();\n", ""), "")[0].severity, "warning");
  }
});

test("token comparison ignores layout and detects exact copies", () => {
  assert.equal(similarity(shingles("let a = 20;"), shingles("let a=20;")), 1);
  assert.equal(similarity(shingles("let a = 20;"), shingles("return other()")), 0);
});

test("snapshot checks detect missing, changed and deleted code", () => {
  const hashes = new Map([["x.ts", "old"], ["d.ts", "old"], ["docs.md", "old"]]);
  const sources = new Map([["x.ts", "new"], ["a.ts", "added"]]);
  assert.deepEqual(graphMismatches(hashes, sources, path => path.endsWith(".ts")), ["x.ts", "a.ts", "d.ts"]);
});

test("test-like names and fake registrations cannot raise the production cap", () => {
  const fake = 'test("placeholder", () => {});\n' + "\n".repeat(800);
  const path = "frontend/tests/logic.test.ts";
  const hard = source => inspectSourceFile(path, source, config).some(item => item.code === "line-hard");
  assert.equal(hard(fake), true);
  assert.equal(hard('import test from "node:test";\n' + fake), false);
  assert.equal(hard('import test from "node:test";\nexport function api() {}\n' + fake), true);
});

test("runner imports must bind the called test, including inside suites", () => {
  const path = "frontend/tests/logic.test.ts";
  const hard = code => inspectSourceFile(path, code + "\n".repeat(801), config).some(x => x.code === "line-hard");
  assert.equal(hard('import "vitest"; function test(){} test("fake", () => {});'), true);
  assert.equal(hard('import { describe } from "vitest"; describe("suite", () => {});'), true);
  assert.equal(hard('import { describe, it } from "vitest"; describe("suite", () => { const it = () => {}; it("fake", () => {}); });'), true);
  assert.equal(hard('import { describe, it as check } from "vitest"; describe("suite", () => { check("case", () => {}); });'), false);
});

test("Rust nested comments cannot close a function early", () => {
  const rust = "fn render() { /* outer /* nested */ } */\n" + "  work();\n".repeat(120) + "}";
  assert.equal(functionIssues("src/lib.rs", rust, "", config.lineCount)[0]?.severity, "error");
});

test("duplicate and malformed graph entries are rejected", () => {
  const entry = { rel_path: "a.ts", sha256: "a".repeat(64) };
  assert.throws(() => uniqueHashes([entry, entry]), /Duplicate/);
  assert.throws(() => uniqueHashes([{ ...entry, sha256: "xyz" }]), /invalid/);
});
