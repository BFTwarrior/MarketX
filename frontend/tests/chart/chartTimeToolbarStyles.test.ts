import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("chart time toolbar matches the compact 38px TradingView footer metrics", () => {
  const toolbar = readFileSync("src/components/chart/ChartTimeToolbar.tsx", "utf8");
  const footer = toolbar.match(/data-testid="chart-time-toolbar" className="([^"]+)"/)?.[1] ?? "";
  const buttons = toolbar.match(/onClick=\{\(\) => void jumpShortcut\(shortcut\.id\)\}[\s\S]*?className=\{cn\(([\s\S]*?)\)\}/)?.[1] ?? "";
  const clock = toolbar.match(/aria-label="Select time zone"[\s\S]*?className="([^"]+)"/)?.[1] ?? "";
  const group = toolbar.match(/<div className="(flex min-w-0 items-center[^"]*)">/)?.[1] ?? "";

  const goTo = toolbar.match(/aria-label="Go to"[\s\S]*?className="([^"]+)"/)?.[1] ?? "";

  assert.match(footer, /h-\[38px\]/);
  assert.match(footer, /pl-2/);
  assert.match(footer, /pr-2/);
  assert.match(footer, /text-sm/);
  assert.match(footer, /border-t/);
  assert.match(footer, /border-toolbar-divider/);
  assert.match(footer, /dark:border-terminal-border/);
  assert.match(footer, /text-toolbar-ink/);
  assert.match(footer, /dark:text-ink-muted/);
  assert.match(buttons, /h-\[38px\]/);
  assert.match(buttons, /px-\[6px\]/);
  assert.match(buttons, /font-normal/);
  assert.match(buttons, /text-toolbar-ink/);
  assert.match(buttons, /dark:text-ink-muted/);
  assert.match(goTo, /text-toolbar-ink/);
  assert.match(goTo, /dark:text-ink-muted/);
  assert.match(clock, /h-\[38px\]/);
  assert.match(clock, /text-sm/);
  assert.match(clock, /text-toolbar-ink/);
  assert.match(clock, /dark:text-ink-muted/);
  assert.match(group, /gap-0/);
});
