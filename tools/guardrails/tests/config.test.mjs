import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readRepositoryFile = (path) => new URL(path, import.meta.url);
const config = JSON.parse(readFileSync(readRepositoryFile("../config.json"), "utf8"));
const packageJson = JSON.parse(readFileSync(readRepositoryFile("../../../package.json"), "utf8"));
const workflow = readFileSync(readRepositoryFile("../../../.github/workflows/guardrails.yml"), "utf8");
const codeowners = readFileSync(readRepositoryFile("../../../.github/CODEOWNERS"), "utf8");

test("keeps the required source and line thresholds centralized", () => {
  assert.deepEqual(config.source.roots, ["frontend", "crates"]);
  assert.ok(config.source.extensions.includes(".css"));
  assert.deepEqual(config.lineCount, {
    target: 400,
    hard: 800,
    testHard: 1200,
    functionTarget: 80,
    functionHard: 120,
    localePacks: ["en", "ja", "vi", "zh", "zh-TW"].map(name => "frontend/src/i18n/locales/" + name + ".ts"),
  });
  assert.equal(config.naming.bannedTerms.includes("marketlens"), true);
  assert.equal(config.duplication.archiveThreshold, 0.4);
  assert.deepEqual(config.duplication.ignorePatterns,
    config.source.ignoredDirectories.filter(dir => dir !== ".git").map(dir => "**/" + dir + "/**"));
  assert.equal(config.duplication.threshold, 3);
  assert.deepEqual(config.duplication.formats, ["javascript", "jsx", "typescript", "tsx", "rust", "css", "scss"] );
});

test("pins the exact owner-authored X source baseline", () => {
  assert.equal(config.baseline.path, "tools/guardrails/legacy-baseline.json");
  const baseline = JSON.parse(readFileSync(readRepositoryFile("../legacy-baseline.json"), "utf8"));
  assert.equal(baseline.schemaVersion, 1);
  assert.deepEqual(baseline.source, {
    repository: "owner-authored X frontend",
    commit: "3b484e9",
    root: "frontend/src",
    testRoot: "frontend/tests",
  });
  assert.equal(baseline.entries.length, 177);
  assert.ok(!baseline.entries.some(entry => entry.path === "frontend/src/app/globals.css"));

  const allowedCodes = new Set(["banned-term", "comment-language", "line-hard", "line-target"]);
  const paths = new Set();
  for (const entry of baseline.entries) {
    assert.match(entry.path, /^frontend\/(src|tests)\/[A-Za-z0-9._/-]+$/);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    assert.ok(entry.suppress.length > 0);
    assert.ok(entry.suppress.every((code) => allowedCodes.has(code)));
    assert.equal(paths.has(entry.path), false);
    paths.add(entry.path);
  }
});

test("pins the duplication tool and exposes test and guardrail commands", () => {
  assert.equal(packageJson.devDependencies.jscpd, "5.4.3");
  assert.equal(packageJson.scripts["test:guardrails"], "node --test tools/guardrails/tests/*.test.mjs");
  assert.equal(packageJson.scripts.guardrails, "node tools/guardrails/check.mjs");
});

test("runs guardrails on pull requests and main pushes with the repository owner", () => {
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /branches:\s*\[main\]/);
  assert.match(workflow, /npm ci/);
  assert.match(workflow, /npm run test:guardrails/);
  assert.match(workflow, /npm run guardrails/);
  assert.match(codeowners, /^\/\.github\/workflows\/ @BFTwarrior$/m);
  assert.match(codeowners, /^\/tools\/guardrails\/ @BFTwarrior$/m);
  assert.match(codeowners, /^\/AGENTS\.md @BFTwarrior$/m);
  assert.match(codeowners, /^\/.github\/CODEOWNERS @BFTwarrior$/m);
  assert.match(codeowners, /^\/package\.json @BFTwarrior$/m);
  assert.match(codeowners, /^\/package-lock\.json @BFTwarrior$/m);
});
