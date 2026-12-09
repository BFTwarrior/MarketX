import { gotoMarketLens } from "./marketLensFixture";
import { expect, test } from "@playwright/test";

test.describe("isolated terminal platforms", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/mt5/symbols", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          connected: true,
          source: "fixture",
          count: 2,
          streamSymbols: ["AAPL"],
          symbols: [
            {
              name: "AAPL",
              path: "Pro\\Stocks\\AAPL",
              description: "Apple Inc.",
              currency_base: "USD",
              currency_profit: "USD",
              digits: 2,
              point: 0.01,
            },
            {
              name: "EURUSD",
              path: "Pro\\Forex\\EURUSD",
              description: "Euro vs US Dollar",
              currency_base: "EUR",
              currency_profit: "USD",
              digits: 5,
              point: 0.00001,
            },
          ],
        }),
      });
    });
  });
  test("localized desktop toolbar stays anchored across chart and trade workspaces", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("app-language", JSON.stringify("vi"));
    });

    const expectToolbarContained = async (expectedWidth: number) => {
      const toolbar = page.locator("[data-top-toolbar]");
      await expect(toolbar).toBeVisible();
      expect(
        await toolbar.evaluate((element) => {
          const toolbarRect = element.getBoundingClientRect();
          const tolerance = 1;
          const childrenContained = Array.from(element.children).every((child) => {
            const rect = child.getBoundingClientRect();
            return (
              rect.left >= toolbarRect.left - tolerance &&
              rect.right <= toolbarRect.right + tolerance
            );
          });
          const terminalShells = Array.from(
            document.querySelectorAll<HTMLElement>(".desktop-terminal"),
          );
          return {
            childrenContained,
            toolbarOverflow: element.scrollWidth - element.clientWidth,
            shellsAnchored: terminalShells.every((shell) => shell.scrollLeft === 0),
            viewportWidth: window.innerWidth,
          };
        }),
      ).toEqual({
        childrenContained: true,
        toolbarOverflow: 0,
        shellsAnchored: true,
        viewportWidth: expectedWidth,
      });
    };

    await page.setViewportSize({ width: 1100, height: 768 });
    await gotoMarketLens(page, "/");

    const desktop = page.locator('[data-platform="desktop"]');
    await expect(desktop).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-platform="mobile"]')).toHaveCount(0);

    for (const width of [1100, 1280, 1431, 1536, 1600, 1720]) {
      await page.setViewportSize({ width, height: 768 });
      await expectToolbarContained(width);

      await desktop.getByRole("button", { name: "Giao dịch", exact: true }).click();
      await expectToolbarContained(width);

      await page.getByRole("button", { name: "Biểu đồ", exact: true }).click();
      await expectToolbarContained(width);
    }
  });
  test("desktop loads only the command-center presentation", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await gotoMarketLens(page, "/");
    const desktop = page.locator('[data-platform="desktop"]');
    await expect(desktop).toBeVisible();
    await expect(page.locator('.mobile-terminal')).toHaveCount(0);
    await expect(desktop.getByLabel('Market X').first()).toBeVisible();
    await expect(desktop.locator('[data-drawing-toolbar]')).toBeVisible();
    await expect(desktop.getByRole('complementary', { name: 'Market sidebar' })).toBeVisible();

    // The standalone SMC dropdown is no longer mounted: the SMC toggles live in
    // the indicator menu's SMC tab now, so drive the menu the desktop renders.
    const indicatorsTrigger = page.locator('[data-toolbar-control="indicators"]');
    await indicatorsTrigger.click();
    const smcTab = page.getByRole('button', { name: 'SMC', exact: true }).first();
    await smcTab.click();
    const smcGroup = page.getByRole('group', { name: 'Smart Money Concepts' });
    await expect(smcGroup).toBeVisible();
    await expect(smcGroup.getByRole('checkbox')).toHaveCount(8);

    await page.keyboard.press('Escape');
    await expect(smcGroup).toHaveCount(0);

    // The right rail replaced the old "Market sidebar" block; it is the desktop
    // panel switcher, so assert every tool it exposes is present and clickable.
    const chartTools = desktop.getByRole('complementary', { name: 'Chart tools' });
    await expect(chartTools).toBeVisible();
    for (const toolName of [
      'Watchlist and details',
      'Alerts',
      'Object tree and Data Window',
      'Pine Editor',
      'API Data Sources',
      'Chart settings',
    ]) {
      await expect(chartTools.getByRole('button', { name: toolName })).toBeVisible();
    }

    const mobileClassNodes = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[class]")).filter((element) =>
        Array.from(element.classList).some((name) => name.startsWith("mobile-")),
      ).length,
    );
    expect(mobileClassNodes).toBe(0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});
