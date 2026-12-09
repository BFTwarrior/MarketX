import { expect, test } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";

/**
 * Smoke coverage for the trade workspace.
 *
 * The trade domain had **no browser spec at all** until this file, which made it
 * the weakest link in the refactor's evidence chain: `TradeWorkspace`,
 * `ContinuousCopierPanel` and `PropRiskGuardCard` were split across many rounds
 * with only typecheck + unit tests as evidence.
 *
 * These tests intentionally assert *structure*, not behaviour: the workspace
 * mounts, its three tabs exist and switch, and the order ticket renders. That is
 * enough to catch the class of breakage a split causes — a component that no
 * longer mounts, a panel that throws on first render, a tab that loses its
 * handler.
 */
test.describe("trade workspace", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await gotoMarketLens(page, "/?workspace=trade");
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({
      timeout: 45_000,
    });
  });

  test("workspace mounts with its account rail and order ticket", async ({ page }) => {
    const workspace = page.locator('main[aria-label="Trade workspace"]');
    await expect(workspace).toBeVisible({ timeout: 30_000 });

    // The order ticket is the one panel that must always be present.
    await expect(page.locator('aside[aria-label="Order ticket"]')).toBeVisible();
  });

  test("toolbar exposes the three trade tabs and switching keeps the shell mounted", async ({
    page,
  }) => {
    const tablist = page.locator('div[role="tablist"][aria-label="Trade data"]');
    await expect(tablist).toBeVisible({ timeout: 30_000 });

    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(3);

    // Walking the tabs must not unmount the workspace shell: if a panel threw,
    // the order ticket would disappear with the error boundary.
    for (const tab of await tabs.all()) {
      await tab.click();
      await expect(page.locator('main[aria-label="Trade workspace"]')).toBeVisible();
      await expect(page.locator('aside[aria-label="Order ticket"]')).toBeVisible();
    }
  });

  test("no runtime error dialog appears on first paint", async ({ page }) => {
    await expect(page.locator('main[aria-label="Trade workspace"]')).toBeVisible({
      timeout: 30_000,
    });

    // Next.js renders a dev-overlay dialog on a runtime exception. A split that
    // breaks a null-guard shows up here rather than as a failed assertion.
    await expect(page.locator('dialog', { hasText: "Runtime" })).toHaveCount(0);
  });
});
