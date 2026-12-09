import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const workspace = readFileSync("src/components/chart/ChartLayoutWorkspace.tsx", "utf8");
const area = readFileSync("src/components/chart/ChartArea.tsx", "utf8");

test("desktop Replay toolbar is mounted once at the shared chart-layout level", () => {
  assert.match(workspace, /import \{ ReplayFloatingToolbar \} from "@\/components\/replay\/ReplayFloatingToolbar"/);
  assert.equal((workspace.match(/<ReplayFloatingToolbar\b/g) ?? []).length, 1);
  assert.match(workspace, /<ReplayFloatingToolbar candles=\{[^}]+\} \/>/);
  // The toolbar used to be gated on !mobileControls; that prop is gone, so the
  // mount is unconditional.
  assert.doesNotMatch(workspace, /mobileControls/);
  assert.equal((area.match(/<ReplayFloatingToolbar\b/g) ?? []).length, 0);
});

test("Replay toolbar stays after the shared pane grid and has no mobile-hosted path", () => {
  const gridEnd = workspace.indexOf("data-chart-layout={preset}");
  const sharedToolbar = workspace.indexOf("<ReplayFloatingToolbar candles=");
  const sharedFooter = workspace.indexOf("data-layout-time-toolbar");
  assert.ok(gridEnd >= 0 && sharedToolbar > gridEnd);
  assert.ok(sharedFooter > sharedToolbar);
  assert.doesNotMatch(area, /<ReplayFloatingToolbar/);
  assert.doesNotMatch(workspace, /mobileHosted/);
});

