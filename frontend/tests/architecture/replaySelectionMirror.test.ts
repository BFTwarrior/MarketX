import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("chart previews mount a passive replay selection mirror only for all charts mode", () => {
  const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
  const mirror = readFileSync("src/components/replay/ReplaySelectionMirrorLayer.tsx", "utf8");
  assert.match(workspace, /replayMode === "all_charts"[\s\S]{0,160}<ReplaySelectionMirrorLayer/);
  assert.match(mirror, /pointerEvents:\s*"none"/);
  assert.doesNotMatch(mirror, /onPointer(?:Down|Move|Up)|onKeyDown|setChartInteractionLocked|setActiveTool/);
});

test("selection mirrors consume shared UTC and scissors height without changing the active input layer", () => {
  const state = readFileSync("src/store/replayUiState.ts", "utf8");
  const active = readFileSync("src/components/replay/ReplaySelectionLayer.tsx", "utf8");
  const mirror = readFileSync("src/components/replay/ReplaySelectionMirrorLayer.tsx", "utf8");
  assert.match(active, /export function formatReplayCursorLabel/);
  assert.match(mirror, /formatReplayCursorLabel\(candidateTime, language\)/);
  assert.doesNotMatch(mirror, /Intl\.DateTimeFormat\("zh-CN"/);
  assert.match(state, /replaySelectionCandidateTimeAtom/);
  assert.match(state, /replaySelectionPointerRatioAtom/);
  assert.match(active, /setCandidateTime\(candidate\?\.time \?\? null\)/);
  assert.match(active, /setPointerRatio\(rect\.height > 0 \? pointerYRef\.current \/ rect\.height : 0\.5\)/);
  assert.match(active, /beginReplaySelectionAtom[\s\S]{0,400}replaySelectionCandidateTimeAtom/);
});

test("selection mirror clips projected future fade and label to the time plot, excluding the price axis", () => {
  const mirror = readFileSync("src/components/replay/ReplaySelectionMirrorLayer.tsx", "utf8");
  const active = readFileSync("src/components/replay/ReplaySelectionLayer.tsx", "utf8");
  assert.match(mirror, /timeScale\.width\(\)/);
  assert.match(mirror, /fillRect\(projectedX, 0, Math\.max\(0, plotWidth - projectedX\)/);
  assert.match(mirror, /Math\.min\(plotWidth - labelWidth \/ 2 - 4, projectedX\)/);
  assert.doesNotMatch(mirror, /rect\.width - projectedX/);
  assert.match(active, /timeScale\.width\(\)/);
  assert.match(active, /fillRect\(x, 0, Math\.max\(0, plotWidth - x\)/);
  assert.match(active, /Math\.min\(plotWidth - labelWidth \/ 2 - 4, x\)/);
});

test("remounted active Replay selector adopts shared UTC and scissors height without reseeding to latest", () => {
  const active = readFileSync("src/components/replay/ReplaySelectionLayer.tsx", "utf8");
  assert.match(active, /const candidateTime = useAtomValue\(replaySelectionCandidateTimeAtom\)/);
  assert.match(active, /const pointerRatio = useAtomValue\(replaySelectionPointerRatioAtom\)/);
  assert.match(active, /candidateTime != null[\s\S]{0,260}nearestReplayCandidateIndex\(candidateTimes, candidateTime\)/);
  assert.match(active, /previewTimeRef\.current = candidateTime/);
  assert.match(active, /pointerYRef\.current = rect\.height \* pointerRatio/);
  assert.match(active, /previewTimeRef\.current \?\? candle\.time/);
});

test("Replay cursor styling is scoped to the current chart element and restored locally", () => {
  const active = readFileSync("src/components/replay/ReplaySelectionLayer.tsx", "utf8");
  const cursor = readFileSync("src/components/chart/replaySelectionCursor.ts", "utf8");
  assert.match(active, /replaySelectionCursorRoot\(chart\)/);
  assert.match(active, /setChartRootCursor\(ctx\?\.chart \?\? null, "none"\)/);
  assert.match(active, /setChartRootCursor\(chart, "default"\)/);
  assert.doesNotMatch(active, /document\.querySelector/);
  assert.match(active, /function setChartRootCursor\(chart: IChartApi \| null, cursor: string\)/);
  assert.match(cursor, /chart\?\.chartElement\(\)\.closest<HTMLElement>\(/);
  assert.doesNotMatch(cursor, /document\.querySelector/);
});
