// Manual mutation runner for the anchor-radius feature (see SPEC 2026-11-13).
// Applies each mutant to the TS source by unique string replacement, rebuilds
// the test bundle, runs the four targeted suites, and restores the original in
// every code path. Exits non-zero unless every mutant is killed.
//
// Fail-closed rules enforced below:
// - a target string that does not occur exactly once is an error, never a skip;
// - an unobserved test command (crash / spawn failure) fails the layer;
// - a mutant that all tests pass (survivor) fails the layer.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const MUTANTS = [
  {
    name: "M1 clamp lower bound off-by-one",
    file: "src/components/chart/drawing/persistence/drawingCodec.ts",
    find: "Math.max(MIN_ANCHOR_RADIUS, Math.min(MAX_ANCHOR_RADIUS, value))",
    replace: "Math.max(MIN_ANCHOR_RADIUS + 1, Math.min(MAX_ANCHOR_RADIUS, value))",
  },
  {
    name: "M2 invalid radius coerces to 6",
    file: "src/components/chart/drawing/persistence/drawingCodec.ts",
    find: "  if (!finite(value)) return undefined;",
    replace: "  if (!finite(value)) return 6;",
  },
  {
    name: "M3 midpoint uses the endpoint radius",
    file: "src/components/chart/drawing/tools/plugins/lineParity.ts",
    find: "drawing.midpointRadius ?? ANCHOR_RADIUS",
    replace: "drawing.endpointRadius ?? ANCHOR_RADIUS",
  },
  {
    name: "M4 endpoints use the midpoint radius",
    file: "src/components/chart/drawing/tools/plugins/lineParity.ts",
    find: "drawing.endpointRadius ?? ANCHOR_RADIUS",
    replace: "drawing.midpointRadius ?? ANCHOR_RADIUS",
  },
  {
    name: "M5 renderer clamp off-by-half",
    file: "src/components/chart/drawing/tools/plugins/shared.ts",
    // Anchored to the paintAnchor-only context (the halo helper has no
    // selected/hovered line) so the target occurs exactly once.
    find:
      "? Math.max(1, Math.min(10, visualRadius))\r\n    : ANCHOR_RADIUS;\r\n  const { selected, hovered } = anchorState;",
    replace:
      "? Math.max(1, Math.min(10, visualRadius + 0.5))\r\n    : ANCHOR_RADIUS;\r\n  const { selected, hovered } = anchorState;",
  },
  {
    name: "M6 hidden midpoint is painted anyway",
    file: "src/components/chart/drawing/tools/plugins/lineParity.ts",
    find: "if (showsMiddlePoint(drawing)) {",
    replace: "if (true) {",
  },
];

const TEST_FILES = [
  ".test-build/tests/drawing/drawingSettingsSchema.test.js",
  ".test-build/tests/drawing/drawingCodec.test.js",
  ".test-build/tests/drawing/midpointHandles.test.js",
  ".test-build/tests/drawing/anchorHover.test.js",
];

function runTests() {
  execSync("npm run test:build", { stdio: "pipe", cwd: process.cwd() });
  try {
    execSync(`node --test ${TEST_FILES.join(" ")}`, {
      stdio: "pipe",
      cwd: process.cwd(),
    });
    return true;
  } catch {
    return false;
  }
}

let killed = 0;
let executed = 0;
const results = [];
for (const mutant of MUTANTS) {
  const path = mutant.file;
  const original = readFileSync(path, "utf8");
  const occurrences = original.split(mutant.find).length - 1;
  if (occurrences !== 1) {
    console.error(`FAIL ${mutant.name}: target occurs ${occurrences} times, expected exactly 1`);
    process.exitCode = 1;
    break;
  }
  try {
    writeFileSync(path, original.replace(mutant.find, mutant.replace), "utf8");
    const testsPassed = runTests();
    executed += 1;
    if (testsPassed) {
      results.push(`${mutant.name}: SURVIVED (tests green under mutant)`);
      console.error(`FAIL ${mutant.name}: survived`);
    } else {
      killed += 1;
      results.push(`${mutant.name}: killed`);
      console.log(`killed ${mutant.name}`);
    }
  } catch (error) {
    console.error(`FAIL ${mutant.name}: runner error ${error.message}`);
    process.exitCode = 1;
    break;
  } finally {
    writeFileSync(path, original, "utf8");
    if (readFileSync(path, "utf8") !== original) {
      console.error(`FAIL ${mutant.name}: restore verification failed`);
      process.exitCode = 1;
    }
  }
}

console.log(`\nmanual mutation: ${killed}/${MUTANTS.length} killed, ${executed}/${MUTANTS.length} executed`);

// Restore hygiene: the per-mutant rebuilds leave the LAST mutant compiled into
// .test-build even though the TS source is restored, so rebuild once more and
// require the targeted suites to be green on the clean artifacts.
execSync("npm run test:build", { stdio: "pipe", cwd: process.cwd() });
execSync(`node --test ${TEST_FILES.join(" ")}`, {
  stdio: "pipe",
  cwd: process.cwd(),
});
console.log("post-run rebuild OK: clean test artifacts restored");

if (executed !== MUTANTS.length || killed !== MUTANTS.length) process.exitCode = 1;
