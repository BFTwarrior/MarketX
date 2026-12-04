import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const subject = ".test-build/src/components/chart/chartRenderSync.js";
const test = ".test-build/tests/chart/chartRenderSync.test.js";
const source = readFileSync(subject, "utf8");
const mutants = [
  ["defer native-paint listeners", "listener();", "queueMicrotask(listener);"],
  ["retain removed listener", "listeners.delete(listener);", "void listener;"],
  ["drop native invalidation", "invalidators.get(chart)?.();", "void chart;"],
];
try {
  for (const [name, before, after] of mutants) {
    if (source.split(before).length !== 2) throw new Error(`Non-unique mutation anchor: ${name}`);
    writeFileSync(subject, source.replace(before, after));
    const result = spawnSync(process.execPath, ["--test", test], { encoding: "utf8" });
    if (result.error || result.status !== 1 || !result.stdout.includes("AssertionError")) {
      throw new Error(`Mutant not killed by assertion: ${name}\n${result.stdout}\n${result.stderr}`);
    }
    console.log(`Killed: ${name}`);
  }
} finally {
  writeFileSync(subject, source);
}
const result = spawnSync(process.execPath, [
  "--experimental-test-coverage", "--test-coverage-lines=100", "--test-coverage-functions=100", "--test-coverage-branches=100",
  "--test-coverage-include=**/src/components/chart/chartRenderSync.js", "--test", test,
], { stdio: "inherit" });
if (result.error || result.status !== 0) process.exit(result.status ?? 1);
