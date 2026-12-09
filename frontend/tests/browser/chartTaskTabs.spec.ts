import { gotoMarketLens } from "./marketLensFixture";
import { expect, test } from "@playwright/test";

test.describe("legacy chart-task strip removal", () => {
  test("desktop chart starts directly below the top toolbar and keeps the price legend", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await gotoMarketLens(page, "/?chartFixture=240&chartFixtureTail=120");
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({
      timeout: 45_000,
    });

    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(page.getByText(/BINANCE:BTCUSDT[，,]\s*15m/)).toHaveCount(0);
    await expect(page.locator(".chart-hud")).toBeVisible();
    await expect(page.locator('[data-chart-slot="0"]')).toBeVisible();

    const geometry = await page.evaluate(() => {
      const header = document
        .querySelector<HTMLElement>("[data-terminal-header]")
        ?.getBoundingClientRect();
      const chart = document
        .querySelector<HTMLElement>('[data-chart-slot="0"]')
        ?.getBoundingClientRect();
      return header && chart ? { headerBottom: header.bottom, chartTop: chart.top } : null;
    });
    expect(geometry).not.toBeNull();
    expect(Math.abs(geometry!.chartTop - geometry!.headerBottom)).toBeLessThanOrEqual(1);
  });
});
