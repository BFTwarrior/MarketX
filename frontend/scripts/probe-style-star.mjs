// Deterministic probe for the chart-style star -> toolbar quick-button flow.
// Drives the real dev-server page over CDP (no coordinate guessing) and reports
// exactly what a user sees after clicking a star, without reloading.
import { chromium } from "playwright";

const URL = process.env.PROBE_URL ?? "http://localhost:3000/";

const el = async (page, label) =>
  page.locator(`[aria-label="${label}"], [title="${label}"]`).first();

const quickButtons = async (page) =>
  page.evaluate(() => {
    const out = [];
    for (const node of document.querySelectorAll("[data-quick-chart-style]")) {
      out.push(node.getAttribute("data-quick-chart-style"));
    }
    return out;
  });

const starState = async (page, id) =>
  page.evaluate((styleId) => {
    const row = document.querySelector(`[data-chart-style="${styleId}"]`);
    const star = row?.querySelector("[data-chart-style-star]");
    return star ? star.getAttribute("aria-pressed") : null;
  }, id);

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on("console", (m) => {
  if (m.type() === "error") console.log("  [console.error]", m.text().slice(0, 160));
});
page.on("pageerror", (e) => console.log("  [pageerror]", String(e).slice(0, 200)));

await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForSelector("[data-chart-style-divider], [data-chart-style]", {
  timeout: 30000,
});

console.log("localStorage seed:", JSON.stringify(await page.evaluate(() =>
  localStorage.getItem("marketlens.chart-style-favorites.v1"))));

// Open the style menu by pressing its trigger (aria-label == current style name).
const trigger = page.locator('button[aria-label="空心K线图"]').first();
await trigger.click();
await page.waitForSelector('[data-chart-style="candles"]', { timeout: 10000 });
console.log("menu OPEN, rows =", await page.locator("[data-chart-style]").count());

const before = await quickButtons(page);
console.log("quick buttons BEFORE star:", JSON.stringify(before));

const starBefore = await starState(page, "bars");
console.log('star[bars] aria-pressed BEFORE:', starBefore);

// Click the star for the bar-chart style. This is the exact user gesture.
await page.locator('[data-chart-style="bars"] [data-chart-style-star]').click();
await page.waitForTimeout(800);

const starAfter = await starState(page, "bars");
const menuStillOpen = (await page.locator('[data-chart-style="candles"]').count()) > 0;
const after = await quickButtons(page);

console.log('star[bars] aria-pressed AFTER :', starAfter);
console.log("menu still open after star   :", menuStillOpen);
console.log("quick buttons AFTER star     :", JSON.stringify(after));
console.log("localStorage AFTER           :", JSON.stringify(await page.evaluate(() =>
  localStorage.getItem("marketlens.chart-style-favorites.v1"))));

console.log("---- VERDICT ----");
console.log("star toggled      :", starBefore !== starAfter ? "PASS" : "FAIL");
console.log("menu stays open   :", menuStillOpen ? "PASS" : "FAIL");
console.log("toolbar grew      :", after.length > before.length ? "PASS" : "FAIL");

await browser.close();
