import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Drawing price-label precision evidence job (opt-in).
 *
 * DOGE's PRICE_FILTER tick is 0.00001, so every price surface must print five
 * decimals. The HTTP layer is stubbed with a deterministic DOGE series so the
 * captured labels do not depend on live market data.
 *
 * Run:
 *   $env:MARKETLENS_EVIDENCE_DIR = "H:\shared\DSH\MarketLens\price-label-evidence"
 *   npx playwright test tests/browser/drawingPriceLabelEvidence.spec.ts
 */
const OUT_DIR = process.env.MARKETLENS_EVIDENCE_DIR
  ? resolve(process.env.MARKETLENS_EVIDENCE_DIR)
  : "";

const DOGE_TICK_SIZE = "0.00001000";
const BINANCE_HOST = "https://data-api.binance.vision";

test.skip(!OUT_DIR, "Set MARKETLENS_EVIDENCE_DIR to capture price-label screenshots");

/** Deterministic DOGE-like 1-minute series around 0.163. */
function dogeKlines(limit: number): unknown[][] {
  let seed = 0x51ee7;
  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return seed / 4_294_967_296;
  };
  const rows: unknown[][] = [];
  let price = 0.1604;
  const stepMs = 60_000;
  const start = Date.now() - limit * stepMs;
  for (let index = 0; index < limit; index += 1) {
    const open = price;
    const close = Math.max(0.05, open + (random() - 0.47) * 0.0009);
    const high = Math.max(open, close) + random() * 0.0004;
    const low = Math.min(open, close) - random() * 0.0004;
    const openTime = start + index * stepMs;
    rows.push([
      openTime,
      open.toFixed(5),
      high.toFixed(5),
      low.toFixed(5),
      close.toFixed(5),
      (500 + Math.floor(random() * 4_000)).toFixed(3),
      openTime + stepMs - 1,
    ]);
    price = close;
  }
  return rows;
}

async function stubBinance(page: Page) {
  await page.route(`${BINANCE_HOST}/api/v3/exchangeInfo*`, async (route) => {
    const symbol = new URL(route.request().url()).searchParams.get("symbol") ?? "DOGEUSDT";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        timezone: "UTC",
        serverTime: Date.now(),
        symbols: [
          {
            symbol,
            filters: [
              {
                filterType: "PRICE_FILTER",
                minPrice: DOGE_TICK_SIZE,
                maxPrice: "1000.00000000",
                tickSize: DOGE_TICK_SIZE,
              },
            ],
          },
        ],
      }),
    });
  });
  await page.route(`${BINANCE_HOST}/api/v3/klines*`, async (route) => {
    const limit = Number(new URL(route.request().url()).searchParams.get("limit") ?? 300);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(dogeKlines(Math.min(Math.max(limit, 120), 1_000))),
    });
  });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

test("DOGEUSDT drawings print five-decimal price labels", async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync(OUT_DIR, { recursive: true });
  await stubBinance(page);

  await gotoMarketLens(page, "/", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForFunction(
    () => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest),
    undefined,
    { timeout: 20_000 },
  );
  await page.evaluate(() => window.__drawingInteractionTest?.changeSymbol("BINANCE:DOGEUSDT"));
  await expect(page.locator("body")).toContainText(/DOGE/, { timeout: 20_000 });
  await expect
    .poll(async () => page.evaluate(() => window.__chartInteractionTest!.snapshot().candleCount), {
      timeout: 30_000,
    })
    .toBeGreaterThan(80);
  await page.evaluate(() => window.__drawingInteractionTest?.clear());

  const pane = await paneBox(page);
  await drawTool(page, "lines", "horizontal", [point(pane, 0.5, 0.42)]);
  await drawTool(page, "lines", "infoLine", [point(pane, 0.22, 0.7), point(pane, 0.5, 0.3)]);
  await drawTool(page, "measurements", "datePriceRange", [
    point(pane, 0.3, 0.72),
    point(pane, 0.68, 0.28),
  ]);
  await drawTool(page, "fibonacci", "fibRetracement", [
    point(pane, 0.34, 0.24),
    point(pane, 0.74, 0.74),
  ]);

  const drawn = await page.evaluate(() =>
    window.__drawingInteractionTest!.snapshot().drawings.map((drawing) => drawing.tool),
  );
  expect(drawn).toEqual(
    expect.arrayContaining(["horizontal", "infoLine", "datePriceRange", "fibRetracement"]),
  );

  const chart = page.getByTestId("price-chart-root");
  await page.evaluate(() => window.__drawingInteractionTest?.snapshot());
  await chart.screenshot({
    path: join(OUT_DIR, "doge-1-four-tools.png"),
    animations: "disabled",
    caret: "hide",
  });

  // Close-up of the horizontal line's axis label plus the Fib level ladder.
  const box = await chart.boundingBox();
  if (box) {
    await page.screenshot({
      path: join(OUT_DIR, "doge-2-price-labels-closeup.png"),
      clip: {
        x: Math.round(box.x + box.width * 0.22),
        y: Math.round(box.y + box.height * 0.18),
        width: Math.round(box.width * 0.62),
        height: Math.round(box.height * 0.62),
      },
      animations: "disabled",
      caret: "hide",
    });
  }
});

async function paneBox(page: Page) {
  const pane = await page.evaluate(() => {
    const box = window.__chartInteractionTest!.snapshot().paneBoxes[0];
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  });
  if (!pane || pane.width < 200 || pane.height < 150) throw new Error("chart pane is not ready");
  return pane;
}

function point(
  pane: { x: number; y: number; width: number; height: number },
  xRatio: number,
  yRatio: number,
) {
  return { x: pane.x + pane.width * xRatio, y: pane.y + pane.height * yRatio };
}

async function drawTool(
  page: Page,
  group: string,
  toolId: string,
  points: Array<{ x: number; y: number }>,
) {
  await page.locator(`[data-drawing-group="${group}"] [data-rail-main]`).click();
  await page.locator(`[data-drawing-tool-id="${toolId}"]`).click();
  for (const target of points) await page.mouse.click(target.x, target.y);
  await expect
    .poll(
      async () =>
        page.evaluate(
          (id) => window.__drawingInteractionTest!.snapshot().drawings.some((d) => d.tool === id),
          toolId,
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}
