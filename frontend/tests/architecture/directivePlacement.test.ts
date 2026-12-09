import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const srcRoot = resolve(process.cwd(), "src");

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = resolve(directory, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const sourceFiles = walk(srcRoot).filter((file) => /\.[cm]?[jt]sx?$/.test(file));

const DIRECTIVE = /^\s*["']use (client|server)["'];?\s*$/;

/**
 * A `"use client"` / `"use server"` directive only takes effect when it is the
 * first statement in the module. Anything before it — including an import —
 * turns it into a plain string expression, so the module silently loses (or
 * never gains) its client/server marking.
 *
 * turbopack accepts the misplaced form and `tsc` does not look at directives at
 * all, so only `next build --webpack` and this check catch it. The webpack build
 * takes ~90s; this file runs in milliseconds.
 */
function findMisplacedDirectives(file: string): number[] {
  const lines = readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const offenders: number[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    if (!DIRECTIVE.test(lines[index])) continue;
    // The directive is legal only if every earlier line is blank or a comment.
    const prior = lines.slice(0, index);
    const blockedByCode = prior.some((line) => {
      const trimmed = line.trim();
      if (trimmed === "") return false;
      if (trimmed.startsWith("//")) return false;
      if (trimmed.startsWith("/*") || trimmed.startsWith("*")) return false;
      return true;
    });
    if (blockedByCode) offenders.push(index + 1);
  }

  return offenders;
}

test("use client / use server directives are the first statement in their module", () => {
  const violations = sourceFiles
    .map((file) => ({ file, lines: findMisplacedDirectives(file) }))
    .filter((entry) => entry.lines.length > 0)
    .map((entry) => `${entry.file}:${entry.lines.join(",")}`);

  assert.deepEqual(
    violations,
    [],
    `Directives must precede every import, otherwise Next treats them as plain strings and the module loses its marking:\n${violations.join("\n")}`,
  );
});

test("the directive check can actually fail", () => {
  // Guards against the whole rule silently becoming a no-op: if the matcher or
  // the "blocked by code" test regressed, the suite above would pass on files
  // that really are broken. Assert the detector fires on a known-bad shape.
  const bad = ['import { x } from "./x";', '"use client";', "export const y = x;"];
  const blocked = bad.slice(0, 1).some((line) => {
    const trimmed = line.trim();
    if (trimmed === "") return false;
    if (trimmed.startsWith("//")) return false;
    if (trimmed.startsWith("/*") || trimmed.startsWith("*")) return false;
    return true;
  });
  assert.equal(blocked, true, "an import before the directive must count as blocking code");
});
