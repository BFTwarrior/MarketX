import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const baseURL = process.env.MARKETLENS_VERIFY_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

try {
  await page.goto(`${baseURL}/?chartFixture=300&chartFixtureTail=120`, { waitUntil: "domcontentloaded", timeout: 45_000 });
  const chart = page.getByTestId("price-chart-root");
  await chart.waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="price-chart-root"] canvas').length > 0, undefined, { timeout: 30_000 });

  const chartBox = await chart.boundingBox();
  assert.ok(chartBox, "chart must have a visible bounding box");
  await chart.click({ button: "right", position: { x: chartBox.width / 2, y: chartBox.height / 2 } });
  await page.getByRole("menuitem", { name: /图表设置|Chart settings/i }).click();

  const dialog = page.locator('[role="dialog"]').filter({ hasText: "设置" }).first();
  await dialog.waitFor({ state: "visible" });
  const tabs = dialog.getByRole("tab");
  assert.equal(await tabs.count(), 7, "chart settings must keep all seven categories");
  for (const tab of await tabs.all()) assert.ok((await tab.locator("svg").count()) > 0, "each category needs a semantic icon");

  await dialog.getByRole("tab", { name: /坐标和线条|Scales/i }).click();
  const countdownToggle = dialog.getByLabel("当前K线结束倒计时");
  await countdownToggle.waitFor({ state: "visible" });
  if (await countdownToggle.isChecked()) await countdownToggle.uncheck();
  await dialog.getByRole("button", { name: /确认|Apply/i }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.barCountdownVisible === false);
  await page.waitForTimeout(250);
  assert.equal(await page.getByTestId("current-price-value").count(), 1, "price value remains after hiding countdown");
  assert.equal(await page.getByTestId("current-price-countdown").count(), 0, "countdown disappears when disabled");

  const boxAfterSave = await chart.boundingBox();
  assert.ok(boxAfterSave, "chart remains visible after save");
  await chart.click({ button: "right", position: { x: boxAfterSave.width / 2, y: boxAfterSave.height / 2 } });
  await page.getByRole("menuitem", { name: /图表设置|Chart settings/i }).click();
  const reopened = page.locator('[role="dialog"]').filter({ hasText: "设置" }).first();
  await reopened.getByRole("tab", { name: /坐标和线条|Scales/i }).click();
  assert.equal(await reopened.getByLabel("当前K线结束倒计时").isChecked(), false, "setting persists after reopen");
  const select = reopened.locator("select").first();
  assert.equal(await select.evaluate((element) => getComputedStyle(element).colorScheme), "dark", "select requests dark native styling");

  await reopened.getByRole("tab", { name: /版面|Appearance/i }).click();
  assert.ok((await reopened.locator("svg.lucide-palette").count()) > 0, "settings color controls expose palette icons");
  console.log("merged-candidates runtime verification passed");
} finally {
  await browser.close();
}
