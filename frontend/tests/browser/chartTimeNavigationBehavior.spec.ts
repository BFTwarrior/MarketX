import { expect, test } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";

test("one-year range switches to daily candles like TradingView", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/api/v1/chart/time-navigation/shortcuts", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        shortcuts: [
          ["1D", "1m"], ["5D", "5m"], ["1M", "30m"], ["3M", "1H"],
          ["6M", "2H"], ["YTD", "1D"], ["1Y", "1D"], ["5Y", "1W"], ["All", "1M"],
        ].map(([id, timeframe]) => ({ id, timeframe, tooltip: id })),
        goTo: { hotkey: { label: "Alt+G", key: "g", altKey: true }, specificTimeTimeframes: [] },
        timeZone: { exchange: "UTC", data: "UTC" },
      }),
    });
  });
  await page.route("**/api/v1/chart/time-navigation/resolve", async (route) => {
    const { shortcut, anchorTime } = route.request().postDataJSON() as {
      shortcut: string;
      anchorTime: number;
    };
    const frame = shortcut === "1Y" ? "1D" : "1W";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        shortcut,
        timeframe: frame,
        tooltip: shortcut,
        mode: "range",
        from: anchorTime - 365 * 86400,
        to: anchorTime,
      }),
    });
  });

  await gotoMarketLens(page, "/?chartFixture=400&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });

  await page.getByRole("button", { name: "1Y", exact: true }).click();
  const timeToolbar = page.getByTestId("chart-time-toolbar");
  await expect(timeToolbar.getByRole("button", { name: "1D", exact: true })).toBeVisible();
  await expect(timeToolbar.getByRole("button", { name: "1Y", exact: true })).toHaveClass(/text-brand/);
});
