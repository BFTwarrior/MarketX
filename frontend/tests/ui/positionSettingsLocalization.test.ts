import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("position settings tabs use the active locale labels", () => {
  const source = readFileSync("src/components/chart/PositionSettingsDialog.tsx", "utf8");
  assert.match(
    source,
    /tabBtn\(id,\s*t\(`drawingSettings\.tab\.\$\{id\}`\)\)/,
    "tab labels must come from the shared drawing settings translations",
  );
});
