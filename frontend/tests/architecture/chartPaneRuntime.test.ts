import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("desktop panes render one runtime with no mobile branch", () => {
  const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  assert.match(workspace, /<ChartPaneRuntime[\s\S]{0,140}key=\{pane\.id\}[\s\S]{0,220}active=\{active\}/);
  // The mobile shell used to swap panes for ChartArea via a mobileControls prop.
  // That path is gone: one runtime renders for every pane.
  assert.doesNotMatch(workspace, /mobileControls/);
  assert.doesNotMatch(workspace, /<ChartArea/);
  assert.doesNotMatch(workspace, /ChartPreviewPane|data-active-chart-surface/);
  assert.doesNotMatch(workspace, /aria-label=\{`Activate chart[\s\S]{0,180}onClick=\{onActivate\}/);
});

test("stable desktop chart separates local gestures from active sync source identity", () => {
  const pane = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  const priceChart = readFileSync("src/components/chart/PriceChart.tsx", "utf8");
  const instanceRuntime = readFileSync("src/components/chart/runtime/chartInstanceSetup.ts", "utf8");
  const viewportSync = readFileSync("src/components/chart/runtime/useChartViewportSync.ts", "utf8");
  const sync = readFileSync("src/components/chart/useChartSynchronization.ts", "utf8");
  const runtime = readFileSync("src/components/chart/chartSyncRuntime.ts", "utf8");
  const interactions = readFileSync("src/components/chart/runtime/chartInstanceInteractions.ts", "utf8");
  assert.match(pane, /onPointerDownCapture=\{\(\) => \{[\s\S]{0,100}hoverIntent\.activateImmediately\(pane\.slot\)/);
  assert.doesNotMatch(pane, /absolute inset-0 z-30 cursor-pointer bg-transparent/);
  assert.match(pane, /<PriceChart/);
  assert.match(pane, /localGestures[\s\S]{0,150}registerAsMain=\{active\}/);
  assert.match(priceChart, /localGestures/);
  assert.match(viewportSync, /if \(interactiveRef\.current\) setCrosshair\(null\)/);
  assert.match(viewportSync, /setMainChart\(chart\)[\s\S]{0,120}setMainChartDefaultViewport\(timeScaleDefaults\(timeframe\)\)/);
  assert.match(instanceRuntime, /data-chart-instance-id/);
  assert.match(instanceRuntime, /chart-runtime-\$\{\+\+chartRuntimeInstanceSequence\}/);
  assert.match(sync, /isActiveSource/);
  assert.match(runtime, /isActiveSource\(\)/);
  assert.match(interactions, /pending\?\.sourceActive && options\.isInteractive\(\)/);
  assert.match(instanceRuntime, /mouseWheel: options\.localGestures/);
  assert.doesNotMatch(runtime, /if \(interactive\) chartSyncHub\.publish\(slot, \{ kind: "crosshair", time: null \}\)/);
});

test("top timeframe command follows the active pane and writes through its slot command", () => {
  const toolbar = readFileSync("src/components/toolbar/TopToolbarChartControls.tsx", "utf8");
  const commands = readFileSync("src/store/chartPaneCommands.ts", "utf8");
  assert.match(toolbar, /const activePane = chartPanes\.find\(\(pane\) => pane\.slot === activeChartSlot\)/);
  assert.match(toolbar, /const timeframe = activePane\?\.initialized \? activePane\.timeframe : globalTimeframe/);
  assert.match(toolbar, /useSetAtom\(setActivePaneTimeframeAtom\)/);
  assert.match(toolbar, /<TimeframeSelector timeframe=\{timeframe\} onChange=\{setTimeframe\} \/>/);
  assert.match(commands, /!get\(chartSyncOptionsAtom\)\.timeframe/);
  assert.match(commands, /return \{ \.\.\.candidate, timeframe \}/);
  assert.match(commands, /initializePanesForPreset\(propagated/);
});

test("pane activation atom updates the sole active slot with drawing and global chart context", () => {
  const commands = readFileSync("src/store/chartPaneCommands.ts", "utf8");
  const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  assert.match(commands, /set\(activeChartSlotAtom, slot\)/);
  assert.match(commands, /set\(setDrawingLayoutContextAtom/);
  assert.match(commands, /set\(setSymbolAtom, symbol\)/);
  assert.match(commands, /set\(setTimeframeAtom, timeframe\)/);
  assert.match(workspace, /activateChartPane\(pane\.slot\)/);
});

test("legacy global-to-pane effect guards stale captures and never reverses a pane switch", () => {
  const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  const effect = workspace.match(/useEffect\(\(\) => \{\s*const switchedPane[\s\S]*?\n  \}, \[[\s\S]*?\n  \]\);/)?.[0];
  assert.ok(effect);
  assert.match(effect, /isCurrentPaneProjection\([\s\S]*?\)\) return;/);
  assert.match(effect, /if \(switchedPane[\s\S]*?return;/);
  assert.doesNotMatch(effect, /setTimeframe\(|setSymbol\(/);
});

test("each chart instance exposes its own visible ranges in diagnostic DOM attributes", () => {
  const hook = readFileSync("src/components/chart/runtime/useChartInstance.ts", "utf8");
  const instance = readFileSync("src/components/chart/runtime/chartInstanceSetup.ts", "utf8");
  const cleanup = readFileSync("src/components/chart/runtime/chartInstanceCleanup.ts", "utf8");
  assert.match(hook, /const setup = setupChartInstance\(/);
  assert.match(hook, /const interactions = installChartInstanceInteractions\(/);
  assert.match(hook, /return \(\) => cleanupChartInstance\(runtime, options, setup, interactions, stores\)/);
  assert.match(instance, /process\.env\.NODE_ENV !== "production"/);
  assert.match(instance, /const timeScale = chart\.timeScale\(\)/);
  assert.match(instance, /timeScale\.getVisibleRange\(\)/);
  assert.match(instance, /timeScale\.getVisibleLogicalRange\(\)/);
  assert.match(instance, /data-chart-visible-time-range/);
  assert.match(instance, /data-chart-visible-logical-range/);
  assert.match(instance, /subscribeVisibleLogicalRangeChange\(shell\.syncVisibleRanges\)/);
  assert.match(instance, /subscribeDataChanged\(shell\.syncVisibleRanges\)/);
  assert.match(cleanup, /unsubscribeVisibleLogicalRangeChange\(syncVisibleRanges\)/);
  assert.match(cleanup, /unsubscribeDataChanged\(syncVisibleRanges\)/);
});

test("desktop pane hover waits for stationary intent except replay selection and never intercepts input", () => {
  const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  const hoverIntent = readFileSync("src/components/chart/paneHoverIntent.ts", "utf8");
  assert.match(workspace, /onPointerEnter=\{\(event\) => \{[\s\S]{0,300}event\.pointerType !== "mouse" && event\.pointerType !== "pen"[\s\S]{0,600}hoverIntent\.schedule\(pane\.slot,[\s\S]{0,100}replaySelectionMode !== "idle"/);
  const hoverEnter = workspace.match(/onPointerEnter=\{\(event\) => \{([\s\S]*?)\n      \}\}/)?.[1] ?? "";
  const hoverMove = workspace.match(/onPointerMove=\{\(event\) => \{([\s\S]*?)\n      \}\}/)?.[1] ?? "";
  assert.match(hoverEnter, /if \(event\.buttons !== 0\) \{\s*hoverIntent\.cancel\(\);\s*return;/);
  assert.match(hoverMove, /if \(event\.buttons !== 0\) \{\s*hoverIntent\.cancel\(\);\s*return;/);
  assert.match(workspace, /target\.closest\("button,[^\"]*\[role='button'\]/);
  assert.match(workspace, /onPointerLeave=\{\(\) => hoverIntent\.cancel\(\)\}/);
  assert.match(workspace, /onPointerDownCapture=\{\(\) => \{[\s\S]{0,100}hoverIntent\.activateImmediately\(pane\.slot\)/);
  assert.match(hoverIntent, /PANE_HOVER_INTENT_DELAY_MS = 80/);
  assert.match(hoverIntent, /if \(options\?\.immediate\)[\s\S]{0,100}activate\(slot\)/);
  assert.doesNotMatch(workspace, /onPointerEnter=\{[^}]*preventDefault|onPointerEnter=\{[^}]*stopPropagation/);
});
