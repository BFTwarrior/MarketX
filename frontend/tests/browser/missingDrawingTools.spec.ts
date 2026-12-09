import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Page } from "@playwright/test";
import type { DrawingInteractionTestHarness } from "../../src/components/chart/drawing/testing/testHarnessTypes";
import type { Drawing } from "../../src/types/drawing";

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}

const FIXTURE_URL = "/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2";

async function drawingSnapshot(page: Page) {
  return page.evaluate(() => window.__drawingInteractionTest!.snapshot());
}

async function chooseTool(page: Page, group: string, toolId: string) {
  await page.getByRole("button", { name: group, exact: true }).click();
  await page.locator(`[data-drawing-tool-id="${toolId}"]`).click();
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe(toolId);
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, FIXTURE_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest));
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});

test("new drawing tools use existing chart creation, selection, and toolbar menu patterns", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const point = (x: number, y: number) => ({ x: pane.x + pane.width * x, y: pane.y + pane.height * y });

  await chooseTool(page, "Text", "anchoredNote");
  await page.mouse.click(point(0.22, 0.32).x, point(0.22, 0.32).y);
  const editor = page.locator("[data-inline-text-editor]");
  await expect(editor).toBeVisible();
  await editor.fill("Anchored note");
  await editor.press("Enter");

  await chooseTool(page, "Patterns", "cypherPattern");
  for (const [x, y] of [[0.30, 0.35], [0.38, 0.62], [0.48, 0.46], [0.58, 0.68], [0.68, 0.40]]) {
    const p = point(x, y);
    await page.mouse.click(p.x, p.y);
  }

  await chooseTool(page, "Patterns", "sineLine");
  for (const [x, y] of [[0.28, 0.70], [0.38, 0.50]]) {
    const p = point(x, y);
    await page.mouse.click(p.x, p.y);
  }

  await chooseTool(page, "Fib Retracement", "gannSquareFixed");
  for (const [x, y] of [[0.42, 0.35], [0.58, 0.62]]) {
    const p = point(x, y);
    await page.mouse.click(p.x, p.y);
  }

  const drawings = (await drawingSnapshot(page)).drawings as Drawing[];
  expect(drawings.map((drawing) => drawing.tool)).toEqual([
    "anchoredNote", "cypherPattern", "sineLine", "gannSquareFixed",
  ]);
  expect(drawings.map((drawing) => drawing.points.length)).toEqual([1, 5, 2, 2]);

  const cypherPoint = await page.evaluate(() => {
    const drawing = window.__drawingInteractionTest!.snapshot().drawings.find((item) => item.tool === "cypherPattern")!;
    return window.__drawingInteractionTest!.projectDrawing(drawing.id)?.[0] ?? null;
  });
  expect(cypherPoint).not.toBeNull();
  await page.mouse.click(cypherPoint!.x, cypherPoint!.y);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingIds).toHaveLength(1);
  await expect(page.locator("[data-drawing-toolbar-for]")).toBeVisible();
});

test("Zoom In previews a drag region and zooms to it; Escape cancels a selection", async ({ page }) => {
  const before = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const initial = before.actualLogicalRange!;
  const pane = before.paneBoxes[0];
  await page.getByRole("button", { name: "Zoom In", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("zoomIn");
  const start = { x: pane.x + pane.width * 0.32, y: pane.y + pane.height * 0.3 };
  const end = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.7 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await expect(page.locator("[data-zoom-selection]")).toBeVisible();
  await page.mouse.up();

  await expect.poll(async () => {
    const range = (await page.evaluate(() => window.__chartInteractionTest!.snapshot())).actualLogicalRange;
    return range ? range.to - range.from : 0;
  }).toBeLessThan((initial.to - initial.from) * 0.7);
  expect((await drawingSnapshot(page)).drawings).toHaveLength(0);

  const zoomed = (await page.evaluate(() => window.__chartInteractionTest!.snapshot())).actualLogicalRange!;
  const cancelStart = { x: pane.x + pane.width * 0.2, y: pane.y + pane.height * 0.2 };
  await page.mouse.move(cancelStart.x, cancelStart.y);
  await page.mouse.down();
  await page.mouse.move(cancelStart.x + 80, cancelStart.y + 80, { steps: 2 });
  await expect(page.locator("[data-zoom-selection]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(async () => {
    const range = (await page.evaluate(() => window.__chartInteractionTest!.snapshot())).actualLogicalRange!;
    return Math.abs((range.to - range.from) - (zoomed.to - zoomed.from));
  }).toBeLessThan(0.01);
});
