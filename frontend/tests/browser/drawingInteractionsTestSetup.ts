import { expect, test } from "@playwright/test";
import { FIXTURE_URL } from "./drawingInteractionsTestSupport";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  const base = process.env.MARKETX_DRAWING_TEST_ORIGIN;
  if (!base || !/^http:\/\/127[.]0[.]0[.]1:[0-9]+$/.test(base)) {
    throw new Error("A dedicated loopback Vite test origin is required");
  }
  const target = new URL(FIXTURE_URL, base);
  const response = await page.goto(target.href, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  if (!response?.ok() || page.url() !== target.href) {
    throw new Error("Drawing fixture navigation did not reach the configured test page");
  }
  await expect(page).toHaveTitle("Market X");
  await expect(page.locator('script[src="/@vite/client"]')).toHaveCount(1);
  await expect(page.locator('#app-root [data-chart-state="ready"]').first()).toBeVisible();
  await page.waitForFunction(() =>
    Boolean(window.__drawingInteractionTest && window.__chartInteractionTest),
  );
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({
    timeout: 45_000,
  });
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});
