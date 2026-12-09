import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

/**
 * The terminal used to choose between a desktop and a mobile shell at runtime,
 * and `?platform=mobile` could open the mobile shell on any device. That whole
 * layer is gone: Market X ships one desktop dashboard.
 *
 * These assertions pin the removal so it cannot drift back. They read source
 * files rather than importing them, because the modules themselves no longer
 * exist — a reintroduced platform switch will fail here first.
 */

const frontendRoot = resolve(process.cwd());
const platformLayerFiles = [
  "src/platform/platformPolicy.ts",
  "src/hooks/useTerminalPlatform.ts",
];

test("the runtime platform switch and its hook are gone", () => {
  for (const relative of platformLayerFiles) {
    assert.equal(
      existsSync(resolve(frontendRoot, relative)),
      false,
      `${relative} must not exist: the desktop build has no mobile shell to select`,
    );
  }
});

test("the terminal renders the desktop shell unconditionally", () => {
  const terminalPath = resolve(frontendRoot, "src/components/Terminal.tsx");
  assert.equal(existsSync(terminalPath), true, "Terminal.tsx must exist");

  const source = readFileSyncSafe(terminalPath);
  assert.ok(
    !source.includes("MobileTerminal"),
    "Terminal.tsx must not reference MobileTerminal",
  );
  assert.ok(
    !source.includes("? <MobileTerminal"),
    "Terminal.tsx must not branch on a platform value",
  );
  assert.ok(
    source.includes("<DesktopTerminal />"),
    "Terminal.tsx must render DesktopTerminal unconditionally",
  );
});

test("the mobile component tree is archived, not imported", () => {
  const mobileDir = resolve(frontendRoot, "src/components/mobile");
  assert.equal(
    existsSync(mobileDir),
    false,
    "src/components/mobile must not exist in the desktop build",
  );
});

function readFileSyncSafe(path: string): string {
  // Imported lazily so the assertion above reports a missing file as a plain
  // failure rather than an unhandled throw during module load.
  const { readFileSync } = require("node:fs") as typeof import("node:fs");
  return readFileSync(path, "utf8");
}
