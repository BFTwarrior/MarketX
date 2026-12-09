import { expect, type Page } from "@playwright/test";
import type { DrawingInteractionTestHarness } from "../../src/components/chart/drawing/testing/testHarnessTypes";

/**
 * Shared plumbing for the trendline object-settings specs.
 *
 * The dialog is driven through the real UI only: the harness creates the
 * drawing, everything else is clicked. Kept here so the window-chrome spec and
 * the per-tab spec cannot drift apart.
 */
export const VIEWPORT = { width: 1920, height: 1080 };

export type SettingsTab = "样式" | "文本" | "坐标" | "可见范围";

export type SettingsDialog = ReturnType<Page["getByRole"]>;

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}

export async function drawingSnapshot(page: Page) {
  return page.evaluate(() => {
    if (!window.__drawingInteractionTest) throw new Error("Drawing test harness unavailable");
    return window.__drawingInteractionTest.snapshot();
  });
}

export async function pinChineseUi(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("app-language", JSON.stringify("zh"));
    } catch {
      /* private mode */
    }
  });
}

export async function openTrendlineSettings(page: Page) {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.62 };
  const end = { x: pane.x + pane.width * 0.66, y: pane.y + pane.height * 0.36 };

  await page.getByRole("button", { name: /^(Trend line|趋势线)$/ }).click();
  await page.locator('[data-drawing-tool-id="trendline"]').click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  await page.keyboard.press("Escape");
  if ((await drawingSnapshot(page)).activeTool !== "crosshair") {
    const crosshairTool = page.locator('[data-drawing-tool-id="crosshair"]');
    if (await crosshairTool.count()) await crosshairTool.last().click();
    else await page.getByRole("button", { name: /^(Cross|十字线)\b/ }).last().click();
  }
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");

  const created = (await drawingSnapshot(page)).drawings[0];
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.id,
  );
  expect(projected).not.toBeNull();
  const [a, b] = projected!;

  const dialog = page.getByRole("dialog", { name: /settings$/i });
  // Double-clicking a trendline opens its settings, but the invisible text
  // hotspot at the middle of the line can swallow the click instead. Retry
  // along the line until the dialog shows up.
  let opened = false;
  for (const fraction of [0.3, 0.2, 0.4, 0.75]) {
    await page.mouse.dblclick(a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction);
    try {
      await expect(dialog).toBeVisible({ timeout: 2_000 });
      opened = true;
      break;
    } catch {
      await page.keyboard.press("Escape");
    }
  }
  expect(opened, "trendline settings dialog should open on double click").toBe(true);
  return { dialog, original: created };
}

export async function selectTab(dialog: SettingsDialog, label: SettingsTab) {
  const tab = dialog.getByRole("tab", { name: label });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

export async function dialogBox(dialog: SettingsDialog) {
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

/** Opens a TvSelect trigger and returns the option labels it exposes. */
export async function openSelect(
  page: Page,
  trigger: ReturnType<Page["getByRole"]>,
) {
  await trigger.click();
  const menu = page.locator(".popover-panel.fixed").last();
  await expect(menu).toBeVisible();
  const labels = await menu.getByRole("menuitem").evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label") ?? (item.textContent ?? "").trim()),
  );
  return { menu, labels };
}
