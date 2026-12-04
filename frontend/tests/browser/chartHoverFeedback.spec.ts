import { expect, test } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";

test("time-range hover tooltip stays above its trigger and follows theme colors", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });

  const lightToggle = page.getByRole("button", { name: /Light theme|浅色主题/ });
  if (await lightToggle.count()) await lightToggle.click();

  const shortcut = page.getByRole("button", { name: "1D", exact: true });
  const tooltip = page.getByText("1 day", { exact: true });

  const verifyThemeHover = async () => {
    await shortcut.hover();
    await expect(tooltip).toBeVisible();
    await expect(shortcut).toHaveCSS("background-color", /rgb\(/);

    const result = await page.evaluate(() => {
      const shortcutElement = [...document.querySelectorAll("button")]
        .find((element) => element.textContent?.trim() === "1D");
      const tooltipElement = [...document.querySelectorAll<HTMLElement>("[data-chart-ui]")]
        .find((element) => element.textContent?.trim() === "1 day");
      if (!shortcutElement || !tooltipElement) return null;
      const root = getComputedStyle(document.documentElement);
      const asRgb = (variable: string) => `rgb(${root.getPropertyValue(variable).trim().replaceAll(" ", ", ")})`;
      const shortcutRect = shortcutElement.getBoundingClientRect();
      const tooltipRect = tooltipElement.getBoundingClientRect();
      return {
        theme: root.getPropertyValue("--hover-rgb").trim(),
        shortcutBackground: getComputedStyle(shortcutElement).backgroundColor,
        expectedHover: asRgb("--hover-rgb"),
        tooltipBackground: getComputedStyle(tooltipElement).backgroundColor,
        expectedTooltipBackground: asRgb("--surface-raised-rgb"),
        tooltipBorder: getComputedStyle(tooltipElement).borderTopColor,
        expectedTooltipBorder: asRgb("--border-strong-rgb"),
        tooltipText: getComputedStyle(tooltipElement).color,
        expectedTooltipText: asRgb("--text-rgb"),
        shortcutRect: { x: shortcutRect.x, y: shortcutRect.y, width: shortcutRect.width },
        tooltipRect: { x: tooltipRect.x, y: tooltipRect.y, width: tooltipRect.width, bottom: tooltipRect.bottom },
        tooltipPosition: getComputedStyle(tooltipElement).position,
      };
    });

    expect(result).not.toBeNull();
    expect(result!.shortcutBackground).toBe(result!.expectedHover);
    expect(result!.tooltipBackground).toBe(result!.expectedTooltipBackground);
    expect(result!.tooltipBorder).toBe(result!.expectedTooltipBorder);
    expect(result!.tooltipText).toBe(result!.expectedTooltipText);
    expect(result!.tooltipPosition).toBe("fixed");
    expect(Math.abs(result!.tooltipRect.x + result!.tooltipRect.width / 2 - (result!.shortcutRect.x + result!.shortcutRect.width / 2))).toBeLessThanOrEqual(1);
    expect(result!.tooltipRect.bottom).toBeLessThanOrEqual(result!.shortcutRect.y - 6);
  };

  await verifyThemeHover();
  await page.getByRole("button", { name: /Dark theme|深色主题/ }).click();
  await verifyThemeHover();
});
