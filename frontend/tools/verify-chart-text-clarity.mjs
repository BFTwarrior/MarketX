import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseURL = process.env.MARKETLENS_TEST_BASE_URL || "http://localhost:3000";

async function verifyTargetServer() {
  const response = await fetch(new URL("/api/test/ready", baseURL), {
    signal: AbortSignal.timeout(4_000),
    cache: "no-store",
  });
  assert.equal(response.status, 200, "MarketLens readiness endpoint must return HTTP 200");
  const body = await response.json();
  assert.equal(body.service, "marketlens");
  assert.equal(body.apiVersion, 1);
  assert.equal(path.resolve(body.projectRoot), frontendRoot);
}

async function readMarker(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="price-chart-root"]');
    const marker = document.querySelector('[data-testid="current-price-marker"]');
    const value = document.querySelector('[data-testid="current-price-value"]');
    const countdown = document.querySelector('[data-testid="current-price-countdown"]');
    const cells = root?.querySelector("table")?.rows[0]
      ? Array.from(root.querySelector("table").rows[0].cells).filter(
          (cell) => cell.getBoundingClientRect().width > 0,
        )
      : [];
    if (!root || !marker || !value || !countdown || cells.length < 2) return null;

    const rootRect = root.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    const scaleRect = cells.at(-1).getBoundingClientRect();
    const priceStyle = getComputedStyle(value);
    const countdownStyle = getComputedStyle(countdown);
    return {
      viewportWidth: window.innerWidth,
      symbolPillCount: document.querySelectorAll('[data-testid="current-price-symbol"]').length,
      price: value.textContent?.trim(),
      countdown: countdown.textContent?.trim(),
      accessibleLabel: marker.getAttribute("aria-label"),
      symbol: marker.getAttribute("data-symbol"),
      priceFontSize: priceStyle.fontSize,
      priceFontFamily: priceStyle.fontFamily,
      countdownFontSize: countdownStyle.fontSize,
      countdownFontFamily: countdownStyle.fontFamily,
      rootOverflow: getComputedStyle(root).overflow,
      rootRight: rootRect.right,
      markerLeft: markerRect.left,
      markerRight: markerRect.right,
      markerWidth: markerRect.width,
      priceScaleLeft: scaleRect.left,
      priceScaleRight: scaleRect.right,
      priceScaleWidth: scaleRect.width,
    };
  });
}

function assertTypographyAndGeometry(result, width) {
  assert.ok(result, `Chart marker and price scale must render at ${width}px`);
  assert.equal(result.viewportWidth, width);
  assert.equal(result.symbolPillCount, 0);
  assert.ok(result.price, "Price text must remain visible");
  assert.ok(result.countdown, "Bar countdown must remain visible");
  assert.equal(result.symbol, "EURUSD");
  assert.match(result.accessibleLabel || "", /EURUSD current price/);
  assert.equal(result.priceFontSize, "12px");
  assert.match(result.priceFontFamily, /Inter|SF Pro Display|Segoe UI/);
  assert.equal(result.countdownFontSize, "11px");
  assert.match(result.countdownFontFamily, /Inter|SF Pro Display|Segoe UI/);
  assert.equal(result.rootOverflow, "hidden");
  assert.ok(Math.abs(result.rootRight - result.priceScaleRight) <= 2);
  assert.ok(result.markerLeft >= result.priceScaleLeft - 0.75);
  assert.ok(Math.abs(result.markerWidth - result.priceScaleWidth) <= 0.75);
  assert.ok(result.markerRight <= result.rootRight + 0.5);
}

await verifyTargetServer();
const browser = await chromium.launch({
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.route("**/api/v1/mt5/symbols", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      connected: true,
      bridgeUrl: "fixture",
      source: "playwright",
      count: 1,
      streamSymbols: ["EURUSD"],
      symbols: [{
        name: "EURUSD",
        description: "Euro / US Dollar",
        visible: true,
        digits: 5,
        point: 0.00001,
        spread: 0,
        trade_mode: 4,
        currency_base: "EUR",
        currency_profit: "USD",
      }],
    }),
  }));

  await page.goto(new URL("/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2", baseURL).toString());
  await page.locator('[data-platform="desktop"]').waitFor({ state: "visible", timeout: 45_000 });
  const lastFixtureOpen = 1_704_067_200 + 899 * 60;
  await page.clock.setFixedTime(new Date((lastFixtureOpen + 30) * 1000));
  await page.getByTestId("current-price-marker").waitFor({ state: "visible", timeout: 45_000 });
  await page.waitForTimeout(1_200);

  const wide = await readMarker(page);
  assertTypographyAndGeometry(wide, 1366);
  console.log(`1366px ${JSON.stringify(wide)}`);

  await page.setViewportSize({ width: 1100, height: 768 });
  await page.waitForTimeout(1_000);
  const narrow = await readMarker(page);
  assertTypographyAndGeometry(narrow, 1100);
  console.log(`1100px ${JSON.stringify(narrow)}`);
} finally {
  await browser.close();
}
