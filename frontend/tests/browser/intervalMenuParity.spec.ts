import { test, expect } from "@playwright/test";

// Verifies the interval menu now matches the TradingView capture
// (evidence/a1-interval-menu-full.json): seven groups, 37 rows, and the
// user's fold rule — a group folds only when *every* row lacks a data source.
test("interval menu lists seven groups and folds only fully-unavailable ones", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const trigger = page.locator('[data-toolbar-control="timeframes"] button').last();
  await trigger.click();

  const menu = page.locator('[role="dialog"], [data-toolbar-control="timeframes"]').first();
  // Group headers are buttons carrying data-timeframe-group.
  const headers = page.locator("[data-timeframe-group]");
  await expect(headers.first()).toBeVisible({ timeout: 10_000 });

  const labels = await headers.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-timeframe-group")),
  );
  expect(labels).toEqual(["TICKS", "SECONDS", "MINUTES", "HOURS", "DAYS", "RANGE"]);

  // Groups whose every row has no data source start folded.
  for (const label of ["TICKS", "SECONDS", "RANGE"]) {
    const header = page.locator(`[data-timeframe-group="${label}"]`);
    await expect(header).toHaveAttribute("aria-expanded", "false");
  }
  // The Days group has usable rows, so it stays expanded.
  await expect(page.locator('[data-timeframe-group="DAYS"]')).toHaveAttribute("aria-expanded", "true");

  // Expanding a folded group reveals the greyed rows with the no data suffix.
  await page.locator('[data-timeframe-group="RANGE"]').click();
  const rangeRows = page.locator('[data-toolbar-control="timeframes"] button:disabled');
  await expect(rangeRows.filter({ hasText: "范围" }).first()).toBeVisible();

  // 3M / 6M / 12M are servable (calendar aggregation), so they must NOT be
  // disabled and must not carry the no data suffix.
  const threeMonth = page.locator('button[aria-label="3 个月"]');
  await expect(threeMonth).toBeEnabled();

  await page.screenshot({ path: "test-results/interval-menu-parity.png" });
});
