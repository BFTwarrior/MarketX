import { expect, test } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";

test("native grid follows time zoom, price zoom, and chart resize", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    const target = window as Window & { __marketLensLineDashCalls?: number[][] };
    target.__marketLensLineDashCalls = [];
    const original = CanvasRenderingContext2D.prototype.setLineDash;
    CanvasRenderingContext2D.prototype.setLineDash = function (segments: number[]) {
      target.__marketLensLineDashCalls?.push([...segments]);
      return original.call(this, segments);
    };
  });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=500&chartFixtureTail=200", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __marketLensLineDashCalls?: number[][] }).__marketLensLineDashCalls
      ?.some((segments) => segments.length === 2 && segments[0] === 1 && segments[1] === 4) ?? false,
  )).toBe(true);

  // The dotted grid must also be clearly visible, not the near-invisible
  // hairline that was reported. Assert the live chart options rather than
  // trusting the profile defaults alone.
  const gridContract = await page.evaluate(() =>
    window.__chartInteractionTest?.snapshot().gridLineOptions ?? null);
  expect(gridContract).not.toBeNull();
  expect(gridContract!.vertStyle).toBe(4);
  expect(gridContract!.horzStyle).toBe(4);
  expect(gridContract!.vertVisible).toBe(true);
  expect(gridContract!.horzVisible).toBe(true);
  const alphaOf = (color: string) => {
    const parts = color.replace(/^rgba?\(|\)$/g, "").split(",").map((part) => part.trim());
    return parts.length === 4 ? Number(parts[3]) : 1;
  };
  expect(alphaOf(gridContract!.vertColor)).toBeGreaterThanOrEqual(0.18);
  expect(alphaOf(gridContract!.horzColor)).toBeGreaterThanOrEqual(0.18);

  // The crosshair draws TradingView's long dash (LargeDashed), independent from
  // the dotted grid.
  const crosshairContract = await page.evaluate(() =>
    window.__chartInteractionTest?.snapshot().crosshairLineOptions ?? null);
  expect(crosshairContract).not.toBeNull();
  expect(crosshairContract!.vertStyle).toBe(3);
  expect(crosshairContract!.horzStyle).toBe(3);

  const snapshot = () => page.evaluate(() => {
    const harness = window.__chartInteractionTest;
    if (!harness) throw new Error("Chart interaction harness unavailable");
    return harness.snapshot();
  });

  await expect.poll(async () => (await snapshot()).viewport.logicalRange)
    .not.toBeNull();
  const initial = await snapshot();
  const main = initial.paneBoxes[0];
  const initialLogicalRange = initial.viewport.logicalRange;
  expect(initialLogicalRange).not.toBeNull();
  await page.mouse.move(main.x + main.width * 0.55, main.y + main.height * 0.5);
  // Hovering must paint the crosshair with its own long dash ([6,6]), which is
  // what distinguishes it from the grid's [1,4] dots on the real canvas.
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __marketLensLineDashCalls?: number[][] }).__marketLensLineDashCalls
      ?.some((segments) => segments.length === 2 && segments[0] === 6 && segments[1] === 6) ?? false,
  )).toBe(true);
  await page.mouse.wheel(0, -420);
  await expect.poll(async () => {
    const range = (await snapshot()).viewport.logicalRange;
    return range && initialLogicalRange &&
      Math.abs(Number(range.to) - Number(range.from)) !==
      Math.abs(Number(initialLogicalRange.to) - Number(initialLogicalRange.from));
  }).toBe(true);

  const afterTimeZoom = await snapshot();
  const priceBefore = afterTimeZoom.priceScaleRanges[0];
  expect(priceBefore).not.toBeNull();
  const axisX = afterTimeZoom.paneBoxes[0].x + afterTimeZoom.paneBoxes[0].width - 4;
  const axisY = afterTimeZoom.paneBoxes[0].y + afterTimeZoom.paneBoxes[0].height * 0.5;
  await page.mouse.move(axisX, axisY);
  await page.mouse.down();
  await page.mouse.move(axisX, axisY + 36, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => {
    const current = (await snapshot()).priceScaleRanges[0];
    return current && priceBefore &&
      (current.from !== priceBefore.from || current.to !== priceBefore.to);
  }).toBe(true);

  const beforeResize = await snapshot();
  await page.setViewportSize({ width: 1120, height: 760 });
  await expect.poll(async () => (await snapshot()).paneMetrics.timeScaleWidth)
    .not.toBe(beforeResize.paneMetrics.timeScaleWidth);
  const afterResize = await snapshot();
  expect(new Set(afterResize.paneMetrics.plotAreaWidths).size).toBe(1);
  expect(afterResize.paneMetrics.widthDrift).toBeLessThanOrEqual(1);
});
