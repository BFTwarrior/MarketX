import { expect, test } from "@playwright/test";

test("one-year range preserves the selected intraday interval", async ({ page }) => {
  const base = process.env.MARKETX_CHART_TEST_ORIGIN;
  if (!base || !/^http:\/\/127[.]0[.]0[.]1:[0-9]+$/.test(base)) {
    throw new Error("Set a dedicated loopback chart development origin");
  }
  const target = new URL("/?marketxPreview=binance-ethusdt", base);
  const response = await page.goto(target.href, { waitUntil: "domcontentloaded" });
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveURL(target.href);
  await expect(page).toHaveTitle("Market X");
  await expect(page.locator('script[src="/@vite/client"]')).toHaveCount(1);

  const selected = page.locator('[data-toolbar-control="timeframes"] button[aria-pressed="true"]');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText(/^(15m|15分)$/);
  const timeToolbar = page.getByTestId("chart-time-toolbar");
  const year = timeToolbar.getByRole("button", { name: /^(1Y|1年)$/ });
  await expect(year).toBeEnabled({ timeout: 45_000 });
  await year.click();
  await expect(year).toHaveClass(/bg-toolbar-active/);
  await expect(timeToolbar.getByRole("button", { name: /^(1D|1天)$/ })).toBeVisible();
  await expect(selected).toHaveText(/^(15m|15分)$/);
});
