import { expect, test, type Page } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";

const FIXTURE_URL = "/?chartFixture=600&chartFixtureTail=300";

function snapshot(page: Page) {
  return page.evaluate(() => {
    const harness = window.__chartInteractionTest;
    if (!harness) throw new Error("Chart interaction harness unavailable");
    return harness.snapshot();
  });
}

/** Pick a rail tool through its locale-independent hook. */
async function selectRailTool(page: Page, group: string, tool: string) {
  await page.locator(`[data-drawing-group="${group}"] [data-rail-arrow]`).click();
  const item = page.locator(`[data-drawing-tool-id="${tool}"]`).first();
  await expect(item).toBeVisible();
  await item.click();
}

/**
 * A pan can finish one frame before the viewport controller publishes its final
 * logical range. Read until two consecutive samples agree, so the comparison
 * below measures the tool switch and not the tail of the pan.
 */
async function settledRange(page: Page) {
  let previous: string | null = null;
  await expect.poll(async () => {
    const current = (await snapshot(page)).actualLogicalRange;
    // `null` means the chart has no range yet; never treat that as "settled".
    if (current === null) return false;
    const serialized = JSON.stringify(current);
    const stable = serialized === previous;
    previous = serialized;
    return stable;
  }, { timeout: 10_000, intervals: [80, 120, 200, 300] }).toBe(true);
  return (await snapshot(page)).actualLogicalRange;
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, FIXTURE_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__chartInteractionTest));
});

/**
 * Regression: choosing a drawing tool used to re-apply the whole option set,
 * and re-applying `timeScale.rightOffset` snapped the fractional logical range
 * onto whole bars — the chart visibly jumped sideways on every tool click and
 * repainted the whole pane. Only the crosshair may change here.
 */
test("selecting a drawing tool leaves the viewport and price scale untouched", async ({ page }) => {
  const pane = (await snapshot(page)).paneBoxes[0];

  // Pan first so the logical range carries a fractional offset; an integral
  // range would hide the snapping this test exists to catch.
  await page.mouse.move(pane.x + pane.width * 0.5, pane.y + pane.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(pane.x + pane.width * 0.5 - 60, pane.y + pane.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await settledRange(page);

  const before = await snapshot(page);
  expect(before.actualLogicalRange).not.toBeNull();

  for (const [group, tool] of [
    ["lines", "trendline"],
    ["fibonacci", "fibRetracement"],
    ["shapes", "rectangle"],
    ["shapes", "brush"],
  ] as const) {
    await selectRailTool(page, group, tool);
    // Read straight away as well as after settling: the reported symptom is a
    // visible jump, so a transient move must fail the test too.
    const immediate = await snapshot(page);
    expect(immediate.actualLogicalRange, `${tool} moved the viewport`).toEqual(before.actualLogicalRange);
    await settledRange(page);
    const after = await snapshot(page);
    expect(after.actualLogicalRange, `${tool} moved the viewport after settling`)
      .toEqual(before.actualLogicalRange);
    expect(after.barSpacing, `${tool} changed bar spacing`).toBe(before.barSpacing);
    expect(after.priceScaleVisibleRanges.right, `${tool} rescaled the price axis`)
      .toEqual(before.priceScaleVisibleRanges.right);
  }
});

test("crosshair line visibility follows the selected cursor tool", async ({ page }) => {
  // Cross keeps the native crosshair lines; Arrow hides them.
  await selectRailTool(page, "cursor", "crosshair");
  await expect.poll(async () => (await snapshot(page)).crosshairLineOptions.vertVisible).toBe(true);
  const cross = (await snapshot(page)).crosshairLineOptions;
  expect(cross.horzVisible).toBe(true);

  await selectRailTool(page, "cursor", "cursor");
  await expect.poll(async () => (await snapshot(page)).crosshairLineOptions.vertVisible).toBe(false);
  const arrow = (await snapshot(page)).crosshairLineOptions;
  expect(arrow.horzVisible).toBe(false);

  // Switching back must restore them, and must not disturb the dashed style.
  await selectRailTool(page, "cursor", "crosshair");
  await expect.poll(async () => (await snapshot(page)).crosshairLineOptions.vertVisible).toBe(true);
  expect((await snapshot(page)).crosshairLineOptions.vertStyle).toBe(3);
});
