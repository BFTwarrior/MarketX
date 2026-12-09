import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { gotoMarketLens } from "./marketLensFixture";

const evidenceDir = resolve(
  process.env.MARKETLENS_EVIDENCE_DIR
    ?? "H:/shared/Codex/MT5-tradingview-parity/menu-toolbar-20261125",
);

test("comparison dialog and drawing menus use the TradingView surface", async ({ page }) => {
  await mkdir(evidenceDir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoMarketLens(page, "/");
  await expect(page.locator('[data-platform="desktop"]')).toBeVisible({ timeout: 20_000 });

  await expect(page.locator('[data-drawing-zoom-controls]')).toHaveCount(1);
  await page.screenshot({ path: resolve(evidenceDir, "marketx-toolbar.png") });

  await page.locator('[data-toolbar-control="compare"]').click();
  const dialog = page.locator("[data-tv-comparison-dialog]");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[aria-pressed]')).toHaveCount(6);
  const dialogMetrics = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      width: rect.width,
      height: rect.height,
      borderRadius: style.borderRadius,
      background: style.backgroundColor,
    };
  });
  expect(dialogMetrics.width).toBe(840);
  expect(dialogMetrics.height).toBe(565);
  expect(dialogMetrics.borderRadius).toBe("20px");
  await page.screenshot({ path: resolve(evidenceDir, "marketx-comparison.png") });

  await dialog.locator("input").fill("SOLUSDT");
  await expect(dialog.getByRole("button", { name: /SOLUSDT/ }).first()).toBeVisible();
  const beforeCounts = await page.evaluate(
    () => window.__chartInteractionTest?.snapshot().paneSeriesPointCounts[0] ?? [],
  );
  await dialog.getByRole("button", { name: /SOLUSDT/ }).first().click();
  await expect.poll(async () => {
    const counts = await page.evaluate(
      () => window.__chartInteractionTest?.snapshot().paneSeriesPointCounts[0] ?? [],
    );
    return counts.length;
  }).toBe(beforeCounts.length + 1);
  await expect(dialog).toHaveCount(0);

  const cursorGroup = page.locator('[data-drawing-group="cursor"] [data-rail-group-trigger] button');
  await cursorGroup.click();
  const flyout = page.locator("[data-drawing-flyout]");
  await expect(flyout).toBeVisible();
  await expect(flyout.getByText("Cross", { exact: true })).toBeVisible();
  const flyoutMetrics = await flyout.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const firstRow = element.querySelector<HTMLElement>("[data-drawing-tool-id]");
    return {
      width: rect.width,
      borderRadius: style.borderRadius,
      paddingTop: style.paddingTop,
      firstRowHeight: firstRow?.getBoundingClientRect().height ?? 0,
    };
  });
  expect(flyoutMetrics.width).toBe(244);
  expect(flyoutMetrics.borderRadius).toBe("6px");
  expect(flyoutMetrics.paddingTop).toBe("6px");
  expect(flyoutMetrics.firstRowHeight).toBe(40);
  await page.screenshot({ path: resolve(evidenceDir, "marketx-drawing-menu.png") });
});
