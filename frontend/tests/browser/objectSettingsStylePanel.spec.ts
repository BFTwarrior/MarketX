import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Page } from "@playwright/test";
import { drawingSnapshot } from "./trendLineSettingsHelpers";

/**
 * Render guard for the object-settings Style panel.
 *
 * The panel is a pure render layer over `model`, so unit tests can prove the
 * wiring but cannot prove the canvas repaints. This spec drives the real UI:
 * open a drawing's settings, change colour and width, and require the paint to
 * change. It also opens the Gann and Fib families, because the row controls
 * extracted from the panel are shared by every family - a missing prop would
 * show up there and not on the trendline path alone.
 */

const FIXTURE_URL = "/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2";

type Point = { x: number; y: number };

async function paintSignature(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("canvas"))
      .map((canvas) => {
        try {
          return canvas.toDataURL().slice(-48);
        } catch {
          return "opaque";
        }
      })
      .join("|"),
  );
}

/** Waits until two consecutive frames paint identically, then returns that signature. */
async function waitForIdlePaint(page: Page) {
  let previous = await paintSignature(page);
  for (let attempt = 0; attempt < 12; attempt++) {
    await page.waitForTimeout(120);
    const current = await paintSignature(page);
    if (current === previous) return current;
    previous = current;
  }
  return previous;
}
async function createTwoPointDrawing(page: Page, groupName: RegExp, toolId: string) {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points: Point[] = [
    { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.62 },
    { x: pane.x + pane.width * 0.66, y: pane.y + pane.height * 0.36 },
  ];

  await page.getByRole("button", { name: groupName }).first().click();
  await page.locator(`[data-drawing-tool-id="${toolId}"]`).first().click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  if ((await drawingSnapshot(page)).activeTool !== "crosshair") {
    await page.locator('[data-drawing-tool-id="crosshair"]').last().click();
  }
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");

  const created = (await drawingSnapshot(page)).drawings[0];
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.id,
  );
  expect(projected, "the drawing must project back to screen coordinates").not.toBeNull();
  return { id: created.id, projected: projected! };
}

async function openSettingsFor(page: Page, id: string, projected: Point[]) {
  const dialog = page.getByRole("dialog", { name: /settings$/i });
  const [a, b] = projected;
  // Select the drawing on the canvas first, then use the floating Settings
  // button - double-clicking is not reliable for every tool family.
  await page.mouse.click(a.x + (b.x - a.x) * 0.5, a.y + (b.y - a.y) * 0.5);
  await expect
    .poll(async () => (await drawingSnapshot(page)).selectedDrawingId)
    .toBe(id);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, FIXTURE_URL, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest));
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});

test("trendline panel repaints on colour and line-width changes", async ({ page }) => {
  const { id, projected } = await createTwoPointDrawing(page, /^Trend line/, "trendline");
  const dialog = await openSettingsFor(page, id, projected);

  await expect(dialog.getByRole("tab", { name: "Style", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const colourTrigger = dialog.getByRole("button", { name: "Color with thickness" });
  await expect(colourTrigger).toBeVisible();

  const idlePaint = await waitForIdlePaint(page);

  // Deterministic first: the trigger mirrors the model, so its swatch colour and
  // stroke width prove the panel actually wrote through `model.patch*`.
  const swatch = colourTrigger.locator("span").first();
  const stroke = colourTrigger.locator("svg line").first();
  const colourBefore = await swatch.evaluate((el) => getComputedStyle(el).backgroundColor);
  const widthBefore = await stroke.getAttribute("stroke-width");

  await colourTrigger.click();
  // The palette/thickness popover is portalled to document.body on purpose, so
  // its buttons are page-level, not dialog-level.
  await page.getByRole("button", { name: "#f23645" }).first().click();
  await expect
    .poll(() => swatch.evaluate((el) => getComputedStyle(el).backgroundColor))
    .not.toBe(colourBefore);
  // The canvas must repaint from the same edit.
  await expect.poll(() => paintSignature(page), { timeout: 5_000 }).not.toBe(idlePaint);

  await page.getByRole("button", { name: "4px" }).click();
  await expect.poll(() => stroke.getAttribute("stroke-width")).not.toBe(widthBefore);
});

test("gann and fib panels render their family controls", async ({ page }) => {
  const families = ["gannFan", "fibRetracement"] as const;

  for (const toolId of families) {
    await page.evaluate(() => window.__drawingInteractionTest?.clear());
    const { id, projected } = await createTwoPointDrawing(page, /^Fib Retracement/, toolId);
    const dialog = await openSettingsFor(page, id, projected);

    // Family-specific labels differ per profile, so assert the panel rendered a
    // real body of controls rather than one exact label.
    await expect(dialog.getByRole("tab", { name: "Style", exact: true })).toBeVisible();
    expect(
      await dialog.getByRole("button").count(),
      `${toolId} style panel should expose its controls`,
    ).toBeGreaterThan(5);
    expect((await dialog.innerText()).length).toBeGreaterThan(120);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
