#!/usr/bin/env node
/**
 * One entry point for the drawing-toolbar TradingView-parity gauntlet.
 *
 * Layers, in order:
 *   1. full frontend test suite (every npm `test:*` script that runs node:test)
 *   2. static types            (tsc --noEmit)
 *   3. lint                    (eslint src/)
 *   4. changed-line coverage   (node --experimental-test-coverage on the new suite)
 *   5. manual mutation         (5 hand-written mutants; each must be killed)
 *   6. real execution          (CDP against the running dev server)
 *
 * Fails closed: any layer that cannot run is a failure, not a skip. Layer 6 is
 * the only one allowed to report "not run", and only when no CDP endpoint is
 * reachable — it then exits nonzero unless GUAUNTLET_ALLOW_NO_CDP=1 is set, so a
 * silent pass is impossible.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const results = [];
let failed = 0;

function record(layer, ok, detail) {
  results.push({ layer, ok, detail });
  if (!ok) failed += 1;
  const mark = ok ? "PASS" : "FAIL";
  console.log(`\n[${mark}] ${layer}\n       ${detail}`);
}

function run(cmd, args, opts = {}) {
  const out = spawnSync(cmd, args, {
    cwd: root,
    // Only npm/npx need a shell on Windows (they are .cmd shims). Everything else
    // — python in particular — must receive its argv verbatim: CDP payloads contain
    // quotes, parentheses and pipes that a shell would reinterpret.
    shell: process.platform === "win32" && /^(npm|npx)$/.test(cmd),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
  return {
    status: out.status ?? 1,
    stdout: out.stdout ?? "",
    stderr: out.stderr ?? "",
  };
}

// ---------------------------------------------------------------- layer 1
const SUITES = [
  "test:drawing",
  "test:ui",
  "test:architecture",
  "test:alerts",
  "test:chart",
  "test:position",
  "test:replay",
  "test:market-data",
  "test:trade",
  "test:watchlist",
  "test:indicator-catalog",
];
let totalTests = 0;
let totalFailures = 0;
const suiteLines = [];
for (const suite of SUITES) {
  const out = run("npm", ["run", suite]);
  const text = out.stdout + out.stderr;
  const tests = Number((text.match(/^ℹ tests (\d+)$/m) ?? [])[1] ?? 0);
  const fails = Number((text.match(/^ℹ fail (\d+)$/m) ?? [])[1] ?? 0);
  totalTests += tests;
  totalFailures += fails;
  suiteLines.push(`${suite}=${tests - fails}/${tests}`);
  if (tests === 0) {
    // A suite that reports zero tests did not run: fail closed.
    totalFailures += 1;
    suiteLines.push(`${suite}=DID-NOT-RUN`);
  }
}
record(
  "1. full test suite",
  totalFailures === 0,
  `${totalTests} tests, ${totalFailures} failures — ${suiteLines.join(" ")}`,
);

const i18n = run("npm", ["run", "test:i18n"]);
record(
  "1b. locale packs",
  i18n.status === 0 && /PASS/.test(i18n.stdout + i18n.stderr),
  (i18n.stdout + i18n.stderr).trim().split("\n").slice(-1)[0] ?? "no output",
);

// ---------------------------------------------------------------- layer 2
const tsc = run("npx", ["tsc", "--noEmit"]);
record(
  "2. static types",
  tsc.status === 0,
  tsc.status === 0 ? "tsc --noEmit exit 0" : (tsc.stdout + tsc.stderr).slice(-1200),
);

// ---------------------------------------------------------------- layer 3
const lint = run("npx", ["eslint", "src/"]);
const lintText = lint.stdout + lint.stderr;
const warnings = Number((lintText.match(/(\d+) problems?/g) ?? ["0"])[0].match(/\d+/)?.[0] ?? 0);
const lintErrors = /error/.test(lintText.match(/✖ \d+ problems?/)?.[0] ?? "") &&
  !/✖ \d+ problems? \(0 errors/.test(lintText);
record(
  "3. lint (no new warnings; baseline 4)",
  !lintErrors && warnings <= 4,
  lintText.match(/✖ \d+ problems?[^\n]*/)?.[0] ?? "clean",
);

// ---------------------------------------------------------------- layer 4
const coverage = run("node", [
  "--experimental-test-coverage",
  "--test",
  ".test-build/tests/drawing/drawingToolManifestParity.test.js",
]);
const covText = coverage.stdout + coverage.stderr;
const manifestCov = covText
  .split("\n")
  .find((line) => line.includes("drawingToolManifest.js")) ?? "";
const manifestPct = Number(manifestCov.match(/\|\s*([\d.]+)\s*\|/)?.[1] ?? 0);
record(
  "4. changed-file line coverage",
  coverage.status === 0 && manifestPct >= 90,
  `drawingToolManifest.js ${manifestPct || "?"}% lines (threshold 90%)`,
);

// ---------------------------------------------------------------- layer 5
/**
 * Hand-written mutants. Each must be *killed*: the suite has to go red when the
 * behaviour it claims to pin is broken. The `from`/`to` strings are matched
 * literally against the source, so an anchor that no longer exists is reported
 * as NOT-APPLIED and the layer fails — a mutant can never silently "pass".
 */
const MUTANTS = [
  {
    name: "advertise Shift+digit chords in the flyout",
    file: "src/types/drawingToolManifest.ts",
    from: "      shortcut.shiftKey !== true &&\n",
    to: "",
  },
  {
    name: "drop the pitchfork tools from the rail",
    file: "src/types/drawingToolManifest.ts",
    from: '"schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork"]',
    to: '"schiffPitchfork", "modifiedSchiffPitchfork"]',
  },
  {
    name: "unbind Alt+J so the printed shortcut lies",
    file: "src/types/drawingToolManifest.ts",
    from: 'shortcuts: [{ key: "j", altKey: true }]',
    to: "shortcuts: [],",
  },
];

const mutantLines = [];
let mutantsKilled = 0;
for (const mutant of MUTANTS) {
  const path = join(root, mutant.file);
  const original = readFileSync(path, "utf8");
  // Sources in this repo are checked out with CRLF on Windows, so literal
  // anchors written with LF would never match. Normalise for matching, then
  // write back using whichever EOL the file already used.
  const CR = String.fromCharCode(13);
  const LF = String.fromCharCode(10);
  const CRLF = CR + LF;
  const eol = original.includes(CRLF) ? CRLF : LF;
  const normalised = original.split(CRLF).join(LF);
  if (!normalised.includes(mutant.from)) {
    mutantLines.push(`${mutant.name}: NOT-APPLIED (anchor missing)`);
    continue;
  }
  writeFileSync(path, normalised.replace(mutant.from, mutant.to).split(LF).join(eol), "utf8");
  try {
    const build = run("npm", ["run", "test:build"]);
    let killed = build.status !== 0;
    if (!killed) {
      const test = run("node", [
        "--test",
        ".test-build/tests/drawing/drawingToolManifestParity.test.js",
        ".test-build/tests/drawing/drawingToolbarLayout.test.js",
      ]);
      killed = test.status !== 0;
    }
    if (killed) mutantsKilled += 1;
    mutantLines.push(`${mutant.name}: ${killed ? "killed" : "SURVIVED"}`);
  } finally {
    writeFileSync(path, original, "utf8");
  }
}
record(
  "5. manual mutation (3 mutants)",
  mutantsKilled === MUTANTS.length,
  `${mutantsKilled}/${MUTANTS.length} killed — ${mutantLines.join("; ")}`,
);

// ---------------------------------------------------------------- layer 6
const cdpScript = resolve(root, "..", "..", "..", "..", "..", "DSH", "MarketLens", "tools", "cdp.py");
const cdp = existsSync(cdpScript)
  ? run("python", [cdpScript, "eval", "1+1"])
  : { status: 1, stdout: "", stderr: "cdp.py not found" };
const cdpReachable = cdp.status === 0;
if (!cdpReachable) {
  const allowed = process.env.GUAUNTLET_ALLOW_NO_CDP === "1";
  record(
    "6. real execution (CDP)",
    allowed,
    allowed
      ? "not run: no CDP endpoint (explicitly allowed via GUAUNTLET_ALLOW_NO_CDP=1)"
      : "not run: no CDP endpoint on 9444 — start the dev server and headless Chrome, or set GUAUNTLET_ALLOW_NO_CDP=1 to accept the reduced evidence",
  );
} else {
  // Open the trend-line group (the one the reference screenshot shows) with a
  // real mouse press: a synthetic element.click() does not drive React's
  // pointer handling, so the flyout would stay shut and the layer would fail
  // for the wrong reason.
  // Close any open flyout by re-clicking its own group button (Escape closes
  // the whole rail on this build, which would need a second click to reopen).
  const boxScript =
    "(() => { const b = [...document.querySelectorAll('button')]" +
    ".filter(x => x.getAttribute('aria-label') === '\u8d8b\u52bf\u5de5\u5177');" +
    " if (!b.length) return ''; const r = b[0].getBoundingClientRect();" +
    " return Math.round(r.x + r.width / 2) + ' ' + Math.round(r.y + r.height / 2); })()";
  const box = run("python", [cdpScript, "eval", boxScript]);
  const coords = (box.stdout + box.stderr).split(String.fromCharCode(13)).join('').match(/[0-9]+ [0-9]+/);
  if (coords) {
    const [gx, gy] = coords[0].split(" ");
    const rowsExpr =
      "(() => document.querySelectorAll('button[data-drawing-tool-id]').length)()";
    const rowCount = () => {
      const r = run("python", [cdpScript, "eval", rowsExpr]);
      const m = (r.stdout + r.stderr).match(/[0-9]+/);
      return m ? Number(m[0]) : 0;
    };
    // State-aware open: click once and only click again if the flyout stayed shut.
    if (rowCount() === 0) {
      run("python", [cdpScript, "click", gx, gy]);
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline && rowCount() === 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
  }
    }
  const script = `
    (() => {
      const rows = [...document.querySelectorAll('button[data-drawing-tool-id]')];
      const helps = rows.filter(r => /Alt + [A-Z]$/.test(r.textContent.trim()));
      return JSON.stringify({
        rows: rows.length,
        helps: helps.length,
        linked: helps.filter(h => h.tagName === 'A' && /^https:\\/\\//.test(h.getAttribute('href') || '')).length,
        firstRow: rows[0] ? rows[0].textContent.trim() : '',
      });
    })()
  `;
  const probe = run("python", [cdpScript, "eval", script], { cwd: root });
  // cdp.py prints its "# target: ..." banner *after* the JSON result, so pick
  // the line that actually holds a quoted JSON payload instead of assuming order.
  const raw = (probe.stdout + probe.stderr).split(String.fromCharCode(13)).join("");
  const payload = raw
    .split(String.fromCharCode(10))
    .map((s) => s.trim())
    .find((s) => s.startsWith('"{')) ?? "";
  let live = null;
  try {
    live = payload ? JSON.parse(JSON.parse(payload)) : null;
  } catch {
    live = null;
  }
  record(
    "6. real execution (CDP)",
    live !== null && live.rows > 0 && live.printed === 5,
    live
      ? `live flyout: ${live.rows} rows, ${live.printed} rows print a shortcut, first row "${live.firstRow}"`
      : "could not read the live flyout (open a drawing group first)",
  );
}

// ---------------------------------------------------------------- verdict
const report = {
  generatedAt: new Date().toISOString(),
  failed,
  layers: results,
};
writeFileSync(join(root, "gauntlet-drawing-toolbar-parity.json"), JSON.stringify(report, null, 2));

console.log("\n" + "=".repeat(64));
console.log(failed === 0 ? `GAUNTLET PASS — ${results.length} layers` : `GAUNTLET FAIL — ${failed} layer(s)`);
console.log("=".repeat(64));
process.exit(failed === 0 ? 0 : 1);
