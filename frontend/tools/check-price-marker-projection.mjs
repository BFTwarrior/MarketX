import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const subject = ".test-build/src/components/chart/priceMarkerProjection.js";
const test = ".test-build/tests/chart/priceMarkerProjection.test.js";
const source = readFileSync(subject, "utf8");
const mutants = [
  ["stop following scale frames", "frame = requestFrame(update);", "frame = 0;"],
  ["rewrite stationary DOM", "coordinate !== previous", "true"],
  ["run after unmount", "if (!active)", "if (false)"],
];
try {
  for (const [name, before, after] of mutants) {
    if (source.split(before).length !== 2) throw new Error(`Mutation anchor is not unique: ${name}`);
    writeFileSync(subject, source.replace(before, after));
    const result = spawnSync(process.execPath, ["--test", test], { encoding: "utf8" });
    if (result.error || result.status !== 1 || !result.stdout.includes("AssertionError")) {
      throw new Error(`Mutant was not killed by an assertion: ${name}\n${result.stdout}\n${result.stderr}`);
    }
    console.log(`Killed: ${name}`);
  }
} finally {
  writeFileSync(subject, source);
}
const final = spawnSync(process.execPath, [
  "--experimental-test-coverage", "--test-coverage-lines=100",
  "--test-coverage-functions=100", "--test-coverage-branches=100",
  "--test-coverage-include=**/src/components/chart/priceMarkerProjection.js", "--test", test,
], { stdio: "inherit" });
if (final.error || final.status !== 0) process.exit(final.status ?? 1);
