import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const root = process.cwd();
const files = {
  bottomPanel: "src/components/layout/BottomPanel.tsx",
  runtimeLogsMenuItem: "src/components/layout/RuntimeLogsMenuItem.tsx",
  rightSidebar: "src/components/layout/RightSidebar.tsx",
  rightToolRail: "src/components/layout/RightToolRail.tsx",
  uiStore: "src/store/uiStore.ts",
  chartStore: "src/store/chartStore.ts",
  runtimeApi: "src/services/api/resources/indicatorRuntimeApi.ts",
  runtimeCache: "src/services/indicatorRuntimeCache.ts",
  runtimePolicy: "src/services/indicatorRuntimePolicy.ts",
  definitions: "src/services/indicatorDefinitions.ts",
  indicatorTypes: "src/types/indicators.ts",
  priceChart: "src/components/chart/PriceChart.tsx",
  indicatorLegend: "src/components/chart/IndicatorLegend.tsx",
  indicatorMenu: "src/components/toolbar/IndicatorMenu.tsx",
  indicatorSettings: "src/components/toolbar/IndicatorSettingsDialog.tsx",
  chartArea: "src/components/chart/ChartArea.tsx",
  benchmarkFixtures: "src/services/chartBenchmarkFixtures.ts",
  hotkeys: "src/hooks/useHotkeys.ts",
  candleViewport: "src/services/candleViewport.ts",
  backendCompiler: "../backend/internal/pineruntime/compiler.go",
  backendRuntime: "../backend/internal/pineruntime/builtin_runtime.go",
  backendCatalog: "../backend/internal/pineruntime/builtin_sources.go",
  backendHandler: "../backend/internal/pineruntime/handler.go",
  backendModels: "../backend/internal/pineruntime/models.go",
  // The stateful parser is split across three files; they are read as one body.
  backendStateParserAst: "../backend/internal/pineruntime/stateful_parser_ast.go",
  backendStateParserSource: "../backend/internal/pineruntime/stateful_parser_source.go",
  backendStateParserExpr: "../backend/internal/pineruntime/stateful_parser_expr.go",
  backendStateEval: "../backend/internal/pineruntime/stateful_eval.go",
  backendStateRuntime: "../backend/internal/pineruntime/stateful_runtime.go",
  backendJobs: "../backend/internal/pineruntime/runtime_jobs.go",
} as const;

type SourceKey = keyof typeof files;
const source = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [
    key,
    readFileSync(resolve(root, file), "utf8"),
  ]),
) as Record<SourceKey, string>;

/**
 * The chart runtime was split out of `PriceChart.tsx` into `chart/runtime/*`, so
 * these architecture assertions read the component **and** every runtime module
 * as one body of source.
 *
 * Deliberately broader than the old single-file read: a boundary rule such as
 * "the chart must go through the backend indicator runtime" should hold wherever
 * the chart's code lives, not only in the file that happened to own it first.
 */
const chartRuntimeDir = resolve(root, "src/components/chart/runtime");
source.priceChart =
  source.priceChart +
  "\n" +
  readdirSync(chartRuntimeDir)
    .filter((entry) => entry.endsWith(".ts") || entry.endsWith(".tsx"))
    .sort()
    .map((entry) => readFileSync(resolve(chartRuntimeDir, entry), "utf8"))
    .join("\n");

/**
 * Same treatment for the chart store: its primitive state and shared plumbing
 * were split into `src/store/chart/*`, so ownership assertions read the barrel
 * plus every module behind it.
 */
const chartStoreDir = resolve(root, "src/store/chart");
source.chartStore =
  source.chartStore +
  "\n" +
  readdirSync(chartStoreDir)
    .filter((entry) => entry.endsWith(".ts") || entry.endsWith(".tsx"))
    .sort()
    .map((entry) => readFileSync(resolve(chartStoreDir, entry), "utf8"))
    .join("\n");

const statefulSource =
  source.backendStateParserAst +
  source.backendStateParserSource +
  source.backendStateParserExpr +
  source.backendStateEval +
  source.backendStateRuntime;
const dynamicFrontend = [
  source.chartStore,
  source.runtimeApi,
  source.runtimeCache,
  source.definitions,
  source.priceChart,
  source.indicatorLegend,
  source.indicatorMenu,
  source.indicatorSettings,
  source.chartArea,
  source.benchmarkFixtures,
  source.hotkeys,
].join("\n");

test("Pine editor and saved-script ownership remain separated", () => {
  // Pine is a right-sidebar tab (TradingView parity), registered through the
  // same RightPanelTab union as watchlist/objects/data.
  assert.match(source.uiStore, /export type RightPanelTab =[\s\S]*?"pine"/);
  assert.match(source.rightSidebar, /tab === "pine"/);
  assert.match(source.rightSidebar, /<PineEditor\b/);
  assert.match(source.rightToolRail, /testId="right-tool-pine"/);
  // The bottom dock keeps no Pine residue: no tab entry, no editor mount.
  assert.doesNotMatch(source.bottomPanel, /PineEditor/);
  assert.doesNotMatch(source.bottomPanel, /key: "pine"/);
  assert.doesNotMatch(source.runtimeLogsMenuItem, /"pine"/);
  assert.match(source.chartStore, /const PINE_SCRIPTS_KEY = "pineScripts"/);
  assert.match(source.chartStore, /\bpineScriptsAtom\b/);
  assert.match(source.chartStore, /indicator\.scriptId === script\.id/);
});

test("catalog and user indicators share the backend runtime", () => {
  assert.match(source.runtimeApi, /"indicator-runtime\/compute"/);
  assert.match(source.runtimeApi, /sourceCode: config\.sourceCode/);
  assert.match(source.priceChart, /\bensureIndicatorRuntimeResult\b/);
  assert.doesNotMatch(source.priceChart, /\bensurePineIndicatorResult\b/);
  assert.doesNotMatch(source.priceChart, /type === "CUSTOM"/);

  assert.match(source.backendHandler, /"\/indicator-runtime\/catalog"/);
  assert.match(source.backendHandler, /"\/indicator-runtime\/definition"/);
  assert.match(source.runtimeApi, /\blistIndicatorRuntimeCatalog\b/);
  assert.match(source.definitions, /\bindicatorConfigFromDefinition\b/);
  assert.match(source.indicatorMenu, /\bloadIndicatorCatalog\b/);
  assert.match(source.indicatorSettings, /\bloadIndicatorDefinition\b/);
});

test("frontend indicator UI stays identity-agnostic", () => {
  assert.doesNotMatch(
    dynamicFrontend,
    /\b(SMA|EMA|VWAP|RSI|MACD|ADR|FVG|SWING_SR)\b/,
  );
  assert.doesNotMatch(dynamicFrontend, /\bBUILT_IN_INDICATORS\b/);
  assert.doesNotMatch(dynamicFrontend, /\bdefaultIndicator\(/);
  assert.doesNotMatch(dynamicFrontend, /switch\s*\([^)]*\.type/);
});

test("every backend catalog source reaches the same compiler", () => {
  // Each built-in ships as sources/<TYPE>/{indicator.pine,manifest.json}, so the
  // check has to walk one level down. Scanning the flat root would silently pass
  // on an empty list, which is how a folder-only layout would hide a broken
  // catalog: assert on folder counts, not on "at least one file turned up".
  const sourcesDir = resolve(root, "../backend/internal/pineruntime/sources");
  const folders = readdirSync(sourcesDir, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  );
  assert.ok(folders.length > 0, "backend catalog ships no indicator folders");
  for (const folder of folders) {
    const folderPath = resolve(sourcesDir, folder.name);
    assert.ok(
      existsSync(resolve(folderPath, "indicator.pine")),
      `${folder.name} has no indicator.pine`,
    );
    assert.ok(
      existsSync(resolve(folderPath, "manifest.json")),
      `${folder.name} has no manifest.json`,
    );
  }
  const straySources = readdirSync(sourcesDir).filter((file) => file.endsWith(".pine"));
  assert.deepEqual(
    straySources,
    [],
    "flat .pine files must live in a per-indicator folder so they stay shareable",
  );
  assert.match(source.backendCatalog, /\bindicatorCompileRequest\b/);
  assert.match(source.backendRuntime, /indicatorCompileRequest\(req\)/);
  assert.match(source.backendRuntime, /Compile\(ctx, compileRequest\)/);
  assert.doesNotMatch(source.backendRuntime, /\bcalculate(SMA|FVG)\b/);
});

test("stateful runtime, work limits, and history metadata remain generic", () => {
  assert.match(statefulSource, /\bparseStatefulProgram\b/);
  assert.match(source.backendStateEval, /\bexecuteBlock\b/);
  assert.match(source.backendStateRuntime, /\bstatefulSourceCandidate\b/);
  assert.doesNotMatch(statefulSource, /luxalgo|fair value gap|\bfvg\b/i);

  assert.match(source.backendJobs, /\bdefaultRuntimeWorkers\b/);
  assert.match(source.backendJobs, /queue\s+chan runtimeJobTask/);
  assert.match(source.backendJobs, /inflight\s+map/);
  assert.match(source.backendJobs, /\bstoreLocked\b/);
  assert.match(source.runtimeCache, /MAX_RUNTIME_CANDLES = 5_000/);
  assert.match(source.backendModels, /\bRequiresHistoryContext\b/);
  assert.match(source.runtimeCache, /definition\.requiresHistoryContext/);
  assert.doesNotMatch(source.runtimePolicy, /request\.security/);
  assert.doesNotMatch(source.runtimeCache, /request\.security/);
});

test("legacy Pine caches stay deleted and generic renderers remain supported", () => {
  for (const file of [
    "src/services/pineRuntimeCache.ts",
    "src/services/pineRuntimeCachePolicy.ts",
    "src/services/indicators.ts",
  ]) {
    assert.equal(existsSync(resolve(root, file)), false, `${file} must stay deleted`);
  }
  assert.match(source.priceChart, /\bLineSeries\b/);
  assert.match(source.priceChart, /\bHistogramSeries\b/);
  assert.match(source.priceChart, /\bBaselineSeries\b/);
  assert.match(source.priceChart, /\bindicatorDashboards\b/);
  assert.match(source.indicatorTypes, /\bIndicatorDashboard\b/);
  assert.match(source.candleViewport, /start < points\.length/);
  assert.match(source.candleViewport, /end > 0/);
  assert.match(source.candleViewport, /\breachesLatestCandle\b/);
});
