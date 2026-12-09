import { expect, type Page } from "@playwright/test";

/**
 * Deterministic Binance market-data stubs for browser evidence jobs.
 *
 * The dev server in this workspace has no backend upstream, so the chart's
 * history service cannot fetch real candles. Stubbing the two public Binance
 * REST endpoints gives every evidence run the same DOGE series and the same
 * PRICE_FILTER tick (0.00001), which is exactly what the price-label precision
 * check has to observe.
 */
export const BINANCE_HOST = "https://data-api.binance.vision";
export const DOGE_TICK_SIZE = "0.00001000";

/** Deterministic DOGE-like 1-minute series around 0.16. */
export function dogeKlines(limit: number): unknown[][] {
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

/** Stub exchangeInfo + klines + push so the chart paints without a backend. */
export async function stubDogeMarketData(page: Page): Promise<void> {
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

/** Wait until the chart has a paintable series. */
export async function waitForCandles(page: Page, minimum = 20): Promise<void> {
  await expect
    .poll(
      async () => page.evaluate(() => window.__chartInteractionTest?.snapshot().candleCount ?? 0),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(minimum);
}

/** Point the chart at DOGE and wait for its stubbed history. */
export async function switchToDoge(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.__drawingInteractionTest?.changeSymbol("BINANCE:DOGEUSDT"),
  );
  await expect(page.locator("body")).toContainText(/DOGE/i, { timeout: 30_000 });
  await waitForCandles(page);
}
