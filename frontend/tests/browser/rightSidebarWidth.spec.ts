import { expect, test, type Page } from "@playwright/test";

import { gotoMarketLens } from "./marketLensFixture";

const CHART_URL = "/?chartFixture=900&chartFixtureTail=500";

function rightSeparator(page: Page) {
  return page.locator(
    '[data-terminal-body] [role="separator"][aria-orientation="vertical"]',
  );
}

async function sidebarWidth(page: Page): Promise<number> {
  return page
    .locator("[data-right-panel-tab]")
    .first()
    .evaluate((element) => element.closest("aside")?.getBoundingClientRect().width ?? 0);
}

async function pineBoxWidths(page: Page) {
  const editor = await page.locator('[data-pine-editor="sidebar"]').boundingBox();
  const textarea = await page
    .locator('textarea[aria-label="Pine source code"]')
    .boundingBox();
  return { editor: editor?.width ?? 0, textarea: textarea?.width ?? 0 };
}

/** Positive delta moves the right edge divider right, shrinking the sidebar. */
async function dragRightSeparator(page: Page, deltaX: number) {
  const box = await rightSeparator(page).boundingBox();
  if (!box) throw new Error("right sidebar separator is missing");
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(40, box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + deltaX, y, { steps: 10 });
  await page.mouse.up();
}

async function pressArrow(page: Page, key: "ArrowLeft" | "ArrowRight", times: number) {
  const separator = rightSeparator(page);
  await separator.focus();
  for (let index = 0; index < times; index += 1) {
    await page.keyboard.press(key);
  }
}

async function persistedRightWidth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem("ui") ?? "{}") as {
      panels?: { right?: number };
    };
    return ui.panels?.right ?? 0;
  });
}

test.describe("right sidebar width bounds", () => {
  test("Pine gets 320–720px bounds while other tabs keep 220–460px", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoMarketLens(page, CHART_URL);
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({ timeout: 45_000 });

    // Watchlist remains on the historical bounds.
    const separator = rightSeparator(page);
    await expect(separator).toHaveAttribute("aria-valuemin", "220");
    await expect(separator).toHaveAttribute("aria-valuemax", "460");
    await pressArrow(page, "ArrowLeft", 20);
    await expect(separator).toHaveAttribute("aria-valuenow", "220");
    expect(await sidebarWidth(page)).toBeCloseTo(220, 0);

    // Opening Pine raises the minimum to 320 and the maximum to 720.
    await page.getByTestId("right-tool-pine").click();
    await expect(page.locator('[data-pine-editor="sidebar"]')).toBeVisible();
    await expect(separator).toHaveAttribute("aria-valuemin", "320");
    await expect(separator).toHaveAttribute("aria-valuemax", "720");
    await expect(separator).toHaveAttribute("aria-valuenow", "320");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(320);

    // Fifteen ArrowLeft presses may not shrink the Pine column below 320.
    await pressArrow(page, "ArrowLeft", 15);
    await expect(separator).toHaveAttribute("aria-valuenow", "320");
    const pinned = await pineBoxWidths(page);
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(320);
    expect(pinned.editor).toBeGreaterThanOrEqual(319);
    expect(pinned.textarea).toBeGreaterThanOrEqual(260);
    expect(await persistedRightWidth(page)).toBeGreaterThanOrEqual(320);

    // Keyboard can reach the 720px cap and never exceeds it.
    await pressArrow(page, "ArrowRight", 60);
    await expect(separator).toHaveAttribute("aria-valuenow", "720");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(720);
    expect(await sidebarWidth(page)).toBeLessThanOrEqual(721);
    expect(await persistedRightWidth(page)).toBeGreaterThanOrEqual(720);

    // Actual pointer drag: dragging right at the 720 cap clamps to 320, then
    // dragging left returns to the 720 cap.
    await dragRightSeparator(page, 600);
    await expect(separator).toHaveAttribute("aria-valuenow", "320");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(320);
    await dragRightSeparator(page, -700);
    await expect(separator).toHaveAttribute("aria-valuenow", "720");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(720);

    // Switching to watchlist keeps the current width until the next resize;
    // that resize applies watchlist bounds (max 460), not Pine's 720.
    await page.getByTestId("right-tool-watchlist").click();
    await expect(page.locator('[data-right-panel-tab="watchlist"]')).toBeVisible();
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(720);
    await expect(separator).toHaveAttribute("aria-valuemax", "460");
    await pressArrow(page, "ArrowLeft", 1);
    await expect(separator).toHaveAttribute("aria-valuenow", "460");
    expect(await sidebarWidth(page)).toBeLessThanOrEqual(461);
    await pressArrow(page, "ArrowLeft", 40);
    await expect(separator).toHaveAttribute("aria-valuenow", "220");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(220);
  });

  test("a persisted 220px Pine sidebar hydrates at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoMarketLens(page, CHART_URL);
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({ timeout: 45_000 });

    await page.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem("ui") ?? "{}") as Record<string, unknown>;
      const panels = (ui.panels ?? {}) as Record<string, number>;
      localStorage.setItem(
        "ui",
        JSON.stringify({
          ...ui,
          panels: {
            ...panels,
            bottom: panels.bottom ?? 240,
            left: panels.left ?? 52,
            right: 220,
          },
          rightPanelTab: "pine",
          rightOpen: true,
          bottomOpen: false,
        }),
      );
    });
    await gotoMarketLens(page, CHART_URL);
    await expect(page.locator('[data-pine-editor="sidebar"]')).toBeVisible({ timeout: 30_000 });

    const separator = rightSeparator(page);
    await expect(separator).toHaveAttribute("aria-valuemin", "320");
    await expect(separator).toHaveAttribute("aria-valuenow", "320");
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(320);
    expect(await persistedRightWidth(page)).toBeGreaterThanOrEqual(320);
    const widths = await pineBoxWidths(page);
    expect(widths.editor).toBeGreaterThanOrEqual(319);
    expect(widths.textarea).toBeGreaterThanOrEqual(260);

    // Closing the restored Pine tab falls back to the watchlist without a
    // blank pane, and the width stays usable.
    await page
      .locator('[data-pine-editor="sidebar"] [data-pine-close]')
      .click();
    await expect(page.locator('[data-right-panel-tab="watchlist"]')).toBeVisible();
    expect(await sidebarWidth(page)).toBeGreaterThanOrEqual(320);
  });

  test("the bottom dock no longer advertises Pine", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoMarketLens(page, CHART_URL);
    await expect(page.locator('[data-platform="desktop"]')).toBeVisible({ timeout: 45_000 });

    await page.locator('[data-toolbar-control="panels"]').click();
    const menu = page.locator("[data-dropdown-portal] [role=menu]");
    await expect(menu).toBeVisible();
    await expect(menu.getByText(/Pine/i)).toHaveCount(0);
    await page.keyboard.press("Escape");
  });
});
