#!/usr/bin/env node
/**
 * Locale pack validator.
 *
 * Every `src/i18n/locales/*.ts` message pack must expose exactly the same keys
 * as the Simplified Chinese baseline (`zh.ts`) and keep the same `{placeholder}`
 * names. `satisfies Messages` already guards key coverage at compile time; this
 * script adds the placeholder check that TypeScript cannot express.
 *
 * Usage: npm run test:i18n
 */
import { readFileSync, readdirSync } from "node:fs";
import { basename, resolve } from "node:path";

const localesDir = resolve("src/i18n/locales");
const baselineFile = "zh.ts";

const entryPattern = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")\s*,?\s*(?:\/\/.*)?$/;
const undefinedPattern = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*undefined\s*,?\s*(?:\/\/.*)?$/;
const placeholderPattern = /\{([^{}]+)\}/g;

function parsePack(file) {
  const lines = readFileSync(resolve(localesDir, file), "utf8").split(/\r?\n/);
  const entries = new Map();
  const duplicates = [];
  for (const line of lines) {
    const match = line.match(entryPattern) ?? line.match(undefinedPattern);
    if (!match) continue;
    const key = JSON.parse(match[1]);
    const value = line.match(undefinedPattern) ? undefined : JSON.parse(match[2]);
    if (entries.has(key)) duplicates.push(key);
    entries.set(key, value);
  }
  return { entries, duplicates };
}

function placeholders(value) {
  return [...value.matchAll(placeholderPattern)].map((match) => match[1]).sort();
}

function formatList(items) {
  return items.length === 0 ? "(none)" : items.join(", ");
}

const files = readdirSync(localesDir)
  .filter((file) => file.endsWith(".ts"))
  .filter((file) => file !== "index.ts" && file !== "types.ts")
  .sort();

if (!files.includes(baselineFile)) {
  console.error(`FAIL: baseline locale file ${baselineFile} is missing`);
  process.exit(1);
}

const baseline = parsePack(baselineFile);
const failures = [];

if (baseline.duplicates.length > 0) {
  failures.push(`${baselineFile}: duplicate keys: ${formatList(baseline.duplicates)}`);
}

for (const file of files) {
  const locale = file === baselineFile ? baseline : parsePack(file);
  const code = basename(file, ".ts");

  if (locale.duplicates.length > 0) {
    failures.push(`${file}: duplicate keys: ${formatList(locale.duplicates)}`);
  }

  const missing = [...baseline.entries.keys()].filter((key) => !locale.entries.has(key));
  const extra = [...locale.entries.keys()].filter((key) => !baseline.entries.has(key));
  if (missing.length > 0) failures.push(`${file}: missing keys: ${formatList(missing)}`);
  if (extra.length > 0) failures.push(`${file}: extra keys: ${formatList(extra)}`);

  const mismatched = [];
  const empty = [];
  const explicitUndefined = [...locale.entries.values()].filter((value) => value === undefined).length;
  for (const [key, baselineValue] of baseline.entries) {
    const value = locale.entries.get(key);
    if (value === undefined) continue;
    if (value.trim() === "") empty.push(key);
    const expected = placeholders(baselineValue);
    const actual = placeholders(value);
    if (expected.join("\u0000") !== actual.join("\u0000")) {
      mismatched.push(`${key} (expected ${formatList(expected)}, got ${formatList(actual)})`);
    }
  }
  if (mismatched.length > 0) {
    failures.push(`${file}: placeholder mismatch: ${formatList(mismatched)}`);
  }
  if (empty.length > 0) failures.push(`${file}: empty translations: ${formatList(empty)}`);

  console.log(
    `${file}: ${locale.entries.size} keys, ${explicitUndefined} explicit undefined, ${mismatched.length} placeholder issues, ${missing.length} missing, ${extra.length} extra`,
  );
}

console.log(
  `Baseline ${baselineFile}: ${baseline.entries.size} keys across ${files.length} locale packs.`,
);

if (failures.length > 0) {
  console.error("\nFAIL:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("PASS: locale packs have identical keys and placeholders.");
