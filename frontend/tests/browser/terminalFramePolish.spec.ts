import { expect, test } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";

test.describe("TradingView-style terminal frame", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await gotoMarketLens(page, "/?chartFixture=900&chartFixtureTail=500");
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({ timeout: 45_000 });
  });

  test("chart reaches the frame edges without body gutters or a rounded card", async ({ page }) => {
    const measurements = await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>("[data-terminal-body]");
      const chart = document.querySelector<HTMLElement>("[data-terminal-chart]");
      const header = document.querySelector<HTMLElement>("[data-terminal-header]");
      if (!body || !chart || !header) return null;
      const chartStyle = getComputedStyle(chart);
      return {
        bodyGap: getComputedStyle(body).gap,
        bodyPadding: getComputedStyle(body).padding,
        chartRadius: chartStyle.borderRadius,
        chartBorderWidth: chartStyle.borderWidth,
        toolbarHeight: header.getBoundingClientRect().height,
      };
    });

    expect(measurements).not.toBeNull();
    expect(measurements).toMatchObject({
      bodyGap: "0px",
      bodyPadding: "0px",
      chartRadius: "0px",
      chartBorderWidth: "0px",
      toolbarHeight: 40,
    });
  });

  test("right rail opens watchlist, alerts, object tree/data window, and chart settings", async ({ page }) => {
    const watchlist = page.getByTestId("right-tool-watchlist");
    const alertsRail = page.getByTestId("right-tool-alerts");
    const objects = page.getByTestId("right-tool-objects");
    const settings = page.getByTestId("right-tool-settings");

    await expect(watchlist).toBeVisible();
    await expect(alertsRail).toBeVisible();
    await expect(objects).toBeVisible();
    await expect(settings).toBeVisible();

    await objects.click();
    await expect(objects).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-object-tree]")).toBeVisible();

    await watchlist.click();
    await expect(watchlist).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-right-panel-tab="watchlist"]')).toBeVisible();
    await watchlist.click();
    await expect(watchlist).toHaveAttribute("aria-pressed", "false");

    await alertsRail.click();
    await expect(alertsRail).toHaveAttribute("aria-pressed", "true");
    const alertCenter = page.getByTestId("alert-center");
    await expect(alertCenter).toBeVisible();
    await alertsRail.click();
    await expect(alertCenter).toBeHidden();

    await settings.click();
    await expect(settings).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[role="dialog"][aria-labelledby="chart-settings-title"]')).toBeVisible();
  });

  test("Trade opens a choice over the chart before entering the workbench", async ({ page }) => {
    const trade = page.getByTestId("workspace-trade");
    const panel = page.getByTestId("trade-entry-panel");
    const chart = page.locator('[data-chart-layout="single"] [data-chart-slot]');
    await expect(page.getByTestId("workspace-chart")).toHaveCount(0);

    await trade.click();
    await expect(panel).toBeVisible();
    await expect(chart).toBeVisible();
    await expect(page).not.toHaveURL(/workspace=trade/);

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(trade).toBeFocused();

    await trade.click();
    await panel.getByTestId("trade-entry-simulator").click();
    await expect(page).toHaveURL(/workspace=trade/);
    await expect(page.getByTestId("workspace-trade")).toHaveCount(0);
    const returnToChart = page.getByTestId("workspace-chart");
    const simulatedMode = page.getByRole("button", { name: "Sim", exact: true });
    await expect(simulatedMode).toHaveAttribute("aria-pressed", "true");
    await returnToChart.click();
    await expect(chart).toBeVisible();
    await expect(trade).toBeVisible();

    await trade.click();
    await panel.getByTestId("trade-entry-replay").click();
    await expect(panel).toBeHidden();
    await expect(page.locator("[data-replay-toolbar]")).toBeVisible();
    await expect(page).not.toHaveURL(/workspace=trade/);

    await trade.click();
    await panel.getByTestId("trade-entry-workbench").click();
    await expect(returnToChart).toBeVisible();
    await expect(simulatedMode).toHaveAttribute("aria-pressed", "true");
  });
});
