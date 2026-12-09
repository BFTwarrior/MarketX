import { expect, test } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";
import { pinChineseUi } from "./trendLineSettingsHelpers";

const CHART_URL = "/";

// TV's "Baseline" anchors its base value to the FIRST VISIBLE bar's close and
// re-anchors it whenever the viewport moves — including the moment the style
// is mounted onto an already-positioned viewport.
test.beforeEach(async ({ page }) => {
  await pinChineseUi(page);
  await gotoMarketLens(page, CHART_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await expect(page.locator('[data-toolbar-control="chart-style"]')).toBeVisible({
    timeout: 45_000,
  });
});

async function switchToBaseline(page: import("@playwright/test").Page) {
  await page.click('[data-toolbar-control="chart-style"]');
  await expect(page.locator("[data-chart-style-menu]")).toBeVisible();
  await page.click("[data-chart-style='baseline']");
  await page.waitForTimeout(1500);
}

type AnchorSnapshot = {
  baselineBaseValue: number | null;
  firstVisibleBarClose: number | null;
};

async function readAnchors(page: import("@playwright/test").Page): Promise<AnchorSnapshot> {
  // The overlay series is created after data hydration; poll until the anchor
  // exists so the assertion never races chart readiness.
  await page.waitForFunction(
    () => window.__chartInteractionTest?.snapshot().baselineBaseValue != null,
    { timeout: 30_000 },
  );
  return page.evaluate(() => {
    const api = window.__chartInteractionTest;
    if (!api) return { baselineBaseValue: null, firstVisibleBarClose: null };
    const snap = api.snapshot();
    return {
      baselineBaseValue: snap.baselineBaseValue ?? null,
      firstVisibleBarClose: snap.firstVisibleBarClose ?? null,
    };
  });
}

test("baseline anchors to the first visible close on mount and re-anchors on pan", async ({
  page,
}) => {
  await switchToBaseline(page);

  // Mount onto an already-positioned viewport: the base must equal the first
  // visible close immediately, not the first bar of the loaded history.
  const mounted = await readAnchors(page);
  expect(mounted.baselineBaseValue).not.toBeNull();
  expect(mounted.firstVisibleBarClose).not.toBeNull();
  expect(mounted.baselineBaseValue).toBeCloseTo(mounted.firstVisibleBarClose!, 6);

  // Re-anchor on a viewport change (zoom moves the first visible bar).
  await page.evaluate(() => window.__chartInteractionTest!.setBarSpacing(14));
  await page.waitForTimeout(800);
  const zoomed = await readAnchors(page);
  expect(zoomed.baselineBaseValue).toBeCloseTo(zoomed.firstVisibleBarClose!, 6);
});

test("baseline re-anchors after a history prepend shifts logical indexes", async ({ page }) => {
  await switchToBaseline(page);
  const before = await readAnchors(page);
  expect(before.baselineBaseValue).toBeCloseTo(before.firstVisibleBarClose!, 6);

  await page.evaluate(() => window.__chartInteractionTest!.prependHistory(100));
  await page.waitForTimeout(2500);

  const after = await readAnchors(page);
  // Logical indexes shift when bars prepend; the anchor must track the new
  // first visible bar, not the stale index into the old array.
  expect(after.baselineBaseValue).toBeCloseTo(after.firstVisibleBarClose!, 6);
});
