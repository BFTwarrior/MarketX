import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const path = ".test-build/src/components/chart/nativePriceMarker.js";
const test = ".test-build/tests/chart/nativePriceMarker.test.js";
const source = readFileSync(path, "utf8");
const mutants = [
  ["cache an old candle instead of reading the rendered series", "const source = this.read();", "const source = this.cachedSource ??= this.read();"],
  ["pin tag to screen edge", "context.fillText(source.priceText, 8, y);", "context.fillText(source.priceText, 8, Math.min(Math.max(y, 10), 775));"],
  ["continue refresh after detach", "detached() {", "detached() { return;"],
];
try {
  for (const [name, before, after] of mutants) {
    if (source.split(before).length !== 2) throw new Error(`Mutation anchor not unique: ${name}`);
    writeFileSync(path, source.replace(before, after));
    const result = spawnSync(process.execPath, ["--test", test], { encoding: "utf8" });
    if (result.error || result.status !== 1 || !result.stdout.includes("AssertionError")) throw new Error(`Mutant not killed: ${name}\n${result.stdout}\n${result.stderr}`);
    console.log(`Killed: ${name}`);
  }
} finally { writeFileSync(path, source); }
const result = spawnSync(process.execPath, ["--experimental-test-coverage", "--test-coverage-lines=100", "--test-coverage-branches=100", "--test-coverage-functions=100", "--test-coverage-include=**/src/components/chart/nativePriceMarker.js", "--test", test], { stdio: "inherit" });
if (result.error || result.status !== 0) process.exit(result.status ?? 1);
