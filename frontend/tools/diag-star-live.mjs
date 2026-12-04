/**
 * Live diagnostic: does starring a style actually put a button on the toolbar?
 *
 * Drives the real UI the way a user does — open the style menu, click a star,
 * close the menu — and reports what the toolbar row looks like at each step.
 */
import { chromium } from "playwright";

const URL = process.env.VERIFY_URL ?? "http://127.0.0.1:3000/";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("console", (m) => {
  if (m.type() === "error") console.log("CONSOLE-ERROR:", m.text().slice(0, 300));
});

const quickRow = () =>
  page.$$eval("[data-quick-chart-styles] [data-quick-chart-style]", (n) =>
    n.map((e) => e.getAttribute("data-quick-chart-style")),
  );

try {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.removeItem("marketlens.chart-style-favorites.v1"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("[data-toolbar-control='chart-style']", { timeout: 20000 });

  console.log("1. toolbar style trigger present:", await page.$$eval("[data-toolbar-control='chart-style']", (n) => n.length));
  console.log("2. quick row before starring:", JSON.stringify(await quickRow()));
  console.log("3. stored favorites before:", await page.evaluate(() => window.localStorage.getItem("marketlens.chart-style-favorites.v1")));

  // Open the menu and inspect the star buttons.
  await page.click("[data-toolbar-control='chart-style']");
  await page.waitForSelector("[data-chart-style-menu]", { timeout: 10000 });
  const stars = await page.$$eval("[data-chart-style-menu] [data-chart-style] [data-chart-style-star]", (n) => n.length);
  console.log("4. star buttons in menu:", stars);

  // Star "lineWithMarkers" (renderable, not the active style).
  const starSelector = "[data-chart-style='lineWithMarkers'] [data-chart-style-star]";
  const disabled = await page.$eval(starSelector, (e) => e.disabled);
  console.log("5. star for lineWithMarkers disabled:", disabled);
  await page.click(starSelector);
  await page.waitForTimeout(700);
  console.log("6. stored favorites after star:", await page.evaluate(() => window.localStorage.getItem("marketlens.chart-style-favorites.v1")));
  console.log("7. quick row while menu open:", JSON.stringify(await quickRow()));

  // Close the menu and re-read.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  console.log("8. quick row after closing menu:", JSON.stringify(await quickRow()));

  // Try the same after a reload (does it survive?).
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  console.log("9. quick row after reload:", JSON.stringify(await quickRow()));
  console.log("10. stored favorites after reload:", await page.evaluate(() => window.localStorage.getItem("marketlens.chart-style-favorites.v1")));

  await page.screenshot({ path: "tools/.diag-toolbar.png", clip: { x: 0, y: 0, width: 1600, height: 120 } });
  console.log("11. screenshot: tools/.diag-toolbar.png");
} finally {
  await browser.close();
}
