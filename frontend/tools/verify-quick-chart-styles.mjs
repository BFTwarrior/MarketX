/**
 * Verifies the toolbar quick-style row end to end in a real browser.
 *
 * The design being checked (measured on TradingView Desktop 3.5, 2026-11-16):
 * the quick-style buttons ARE the favourites list — starring adds a button,
 * un-starring removes it. This script drives that by pre-seeding and then
 * mutating the favourites in localStorage, reloading, and asserting the
 * rendered row.
 *
 * Run: node tools/verify-quick-chart-styles.mjs
 */
import { chromium } from "playwright";

const URL = process.env.VERIFY_URL ?? "http://127.0.0.1:3000/";
const FAVORITES_KEY = "marketlens.chart-style-favorites.v1";
const CHART_SETTINGS_KEY = "marketlens.chart-settings.v1";

const results = [];
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push({ name, ok, actual, expected });
  return ok;
}

const browser = await chromium.launch({
  // Use the system Chrome when the bundled headless shell is not installed
  // (this box has Chrome but never ran `npx playwright install`).
  channel: process.env.VERIFY_CHANNEL ?? "chrome",
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });

const readQuickRow = () =>
  page.$$eval("[data-quick-chart-styles] [data-quick-chart-style]", (nodes) =>
    nodes.map((n) => ({
      id: n.getAttribute("data-quick-chart-style"),
      label: n.getAttribute("aria-label"),
      pressed: n.getAttribute("aria-pressed") === "true",
    })),
  );

const readCurrentStyle = () =>
  page.$eval("[data-quick-chart-styles]", () => null).catch(() => null);

async function seed(favorites) {
  await page.evaluate(
    ([key, values]) => window.localStorage.setItem(key, JSON.stringify(values)),
    [FAVORITES_KEY, favorites],
  );
  await page.reload({ waitUntil: "networkidle" });
  // The toolbar is client-rendered; wait for the row or the empty state.
  await page.waitForSelector("[data-toolbar-control='chart-style']", { timeout: 15000 });
}

try {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.removeItem("marketlens.chart-style-favorites.v1"));

  // 1. No favourites -> no quick row at all.
  await seed([]);
  check("empty favourites renders no row", await page.$$eval("[data-quick-chart-styles]", (n) => n.length), 0);

  // 2. Three renderable favourites -> three buttons, in catalog order.
  await seed(["area", "candles", "line"]);
  let row = await readQuickRow();
  check("three stars render three buttons", row.map((r) => r.id), ["candles", "line", "area"]);
  check("buttons carry the localized label", typeof row[0]?.label === "string" && row[0].label.length > 0, true);

  // 3. Starring grows the row by exactly one (the measured 7->9->8->9 behaviour).
  await seed(["area", "candles", "line", "columns"]);
  row = await readQuickRow();
  check("one more star adds one button", row.length, 4);
  check("added style lands in catalog position", row.map((r) => r.id), ["candles", "line", "area", "columns"]);

  // 4. Un-starring shrinks it by exactly one.
  await seed(["area", "candles"]);
  row = await readQuickRow();
  check("one fewer star removes one button", row.map((r) => r.id), ["candles", "area"]);

  // 5. Only unrenderable stars -> no row (no dead grey buttons on the toolbar).
  await seed(["kagi", "range", "volumeFootprint"]);
  check("unrenderable stars render no row", await page.$$eval("[data-quick-chart-styles]", (n) => n.length), 0);

  // 6. Mixed -> only the renderable ones survive.
  await seed(["kagi", "area", "range", "candles"]);
  row = await readQuickRow();
  check("unrenderable stars are dropped", row.map((r) => r.id), ["candles", "area"]);

  // 7. Clicking a button applies that style to the chart.
  await seed(["candles", "area"]);
  await page.click("[data-quick-chart-style='area']");
  await page.waitForTimeout(600);
  const storedStyle = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "{}")?.symbol?.style ?? null,
    CHART_SETTINGS_KEY,
  );
  const pressedAfter = await page.$$eval("[data-quick-chart-style]", (nodes) =>
    nodes.filter((n) => n.getAttribute("aria-pressed") === "true").map((n) => n.getAttribute("data-quick-chart-style")),
  );
  check("clicking a button applies the style", storedStyle, "area");
  check("the applied button is marked selected", pressedAfter, ["area"]);

  // 8. The style menu stays flat — no "收藏" group heading, no duplicated rows.
  await page.click("[data-toolbar-control='chart-style']");
  await page.waitForSelector("[data-chart-style-menu]", { timeout: 8000 });
  const menuRows = await page.$$eval("[data-chart-style-menu] [data-chart-style]", (n) =>
    n.map((e) => e.getAttribute("data-chart-style")),
  );
  const groupLabels = await page.$$eval("[data-chart-style-group-label]", (n) => n.length);
  check("menu still lists every style exactly once", menuRows.length, 21);
  check("menu has no favourites group heading", groupLabels, 0);
} finally {
  await browser.close();
}

let failed = 0;
for (const r of results) {
  if (!r.ok) {
    failed += 1;
    console.log(`FAIL ${r.name}\n  expected ${JSON.stringify(r.expected)}\n  actual   ${JSON.stringify(r.actual)}`);
  } else {
    console.log(`ok   ${r.name}`);
  }
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
