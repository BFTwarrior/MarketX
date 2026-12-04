import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseURL = process.env.MARKETLENS_TEST_BASE_URL ?? "http://localhost:3000";
const readyResponse = await fetch(new URL("/api/test/ready", baseURL), { cache: "no-store" });
assert.equal(readyResponse.status, 200, "MarketLens test readiness endpoint must respond HTTP 200");
const service = await readyResponse.json();
assert.equal(service?.service, "marketlens", "target service must identify as MarketLens");
assert.equal(service?.apiVersion, 1, "target service must expose test API v1");
assert.equal(path.resolve(String(service?.projectRoot ?? "")), frontendRoot, "target service must belong to this checkout");

const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => localStorage.setItem("app-language", "zh"));
  const response = await page.goto(`${baseURL}/?chartFixture=900&chartFixtureTail=500`);
  assert.equal(response?.status(), 200, "MarketLens fixture route must load");

  const toolbar = page.locator("[data-drawing-toolbar]").first();
  const cursorButton = toolbar.getByRole("button", { name: /^光标$/ });
  const cursorMenuButton = toolbar.getByRole("button", { name: "光标 menu" });
  const trendButton = toolbar.getByRole("button", { name: /^趋势工具$/ });
  const trendMenuButton = toolbar.getByRole("button", { name: "趋势工具 menu" });
  await cursorButton.waitFor({ state: "visible" });
  await trendButton.waitFor({ state: "visible" });
  const activeGroupColor = await cursorButton.locator("span.text-brand").evaluate((node) => getComputedStyle(node).color);
  const idleGroupColor = await trendButton.locator("span.text-ink").evaluate((node) => getComputedStyle(node).color);
  assert.notEqual(activeGroupColor, idleGroupColor, "active and idle tool groups must use distinct text colors");
  await trendButton.hover();
  await page.waitForFunction((button) => getComputedStyle(button).opacity === "1", await trendMenuButton.elementHandle());
  assert.equal(await trendMenuButton.evaluate((node) => getComputedStyle(node).opacity), "1", "hovering a group reveals its separate right chevron");
  await trendButton.click();
  assert.equal(await page.locator('body > [data-chart-ui][style*="left"]').count(), 0, "primary group click activates its default tool without opening the menu");
  assert.match((await trendButton.getAttribute("class")) ?? "", /border-brand/, "primary group click selects the group tool");
  await trendMenuButton.click();

  const flyout = page.locator('body > [data-chart-ui][style*="left"]');
  await flyout.waitFor({ state: "visible" });
  const trendline = flyout.locator('[data-drawing-tool-id="trendline"]');
  await trendline.waitFor({ state: "visible" });
  const getWidth = async (locator) => locator.getAttribute("width");
  const dimensions = await trendline.evaluate((node) => {
    const style = getComputedStyle(node);
    return { fontSize: style.fontSize, minHeight: style.minHeight };
  });
  const hotkey = trendline.locator("span").filter({ hasText: "Alt" });
  const star = trendline.locator('[role="button"]');
  const headers = flyout.locator("div[class*='uppercase']");
  const metrics = {
    groupIcon: await getWidth(toolbar.getByRole("button", { name: /^(Icons|图标)$/ }).locator("svg")),
    toolGroupIcon: await getWidth(trendButton.locator("svg")),
    flyoutWidth: await flyout.evaluate((node) => getComputedStyle(node).width),
    row: dimensions,
    toolIcon: await getWidth(trendline.locator("svg").first()),
    hotkeyFontSize: await hotkey.evaluate((node) => getComputedStyle(node).fontSize),
    favoriteIcon: await star.locator("svg").getAttribute("width"),
    favoriteOpacity: await star.evaluate((node) => getComputedStyle(node).opacity),
    sectionTitleFontSize: await headers.first().evaluate((node) => getComputedStyle(node).fontSize),
    sectionDividerCount: await flyout.locator("div[class*='border-t']").count(),
    measureIcon: await getWidth(toolbar.getByRole("button", { name: /^(Measure|测量)$/ }).locator("svg")),
    zoomIcon: await getWidth(toolbar.getByRole("button", { name: /^(Zoom In|放大)$/ }).locator("svg")),
  };
  const { sectionDividerCount, ...visualMetrics } = metrics;
  assert.deepEqual(visualMetrics, {
    groupIcon: "20",
    toolGroupIcon: "20",
    flyoutWidth: "256px",
    row: { fontSize: "14px", minHeight: "40px" },
    toolIcon: "20",
    hotkeyFontSize: "11px",
    favoriteIcon: "16",
    favoriteOpacity: "1",
    sectionTitleFontSize: "11px",
    measureIcon: "20",
    zoomIcon: "20",
  });
  assert.ok(sectionDividerCount > 0, "subsequent menu groups must have separator lines");

  await trendline.click();
  await flyout.waitFor({ state: "detached" });
  const selectedColor = await trendButton.evaluate((node) => getComputedStyle(node).color);
  const selectedClasses = await trendButton.getAttribute("class");
  assert.match(selectedClasses ?? "", /border-brand/, "selecting a tool keeps the group highlighted");
  const selectedIconColor = await trendButton.locator("span.text-brand").evaluate((node) => getComputedStyle(node).color);
  assert.equal(selectedIconColor, activeGroupColor, "selected tool group icon must keep the brand highlight");

  await cursorMenuButton.click();
  const cursorFlyout = page.locator('body > [data-chart-ui][style*="left"]');
  await cursorFlyout.waitFor({ state: "visible" });
  assert.deepEqual(
    await cursorFlyout.locator("[data-drawing-tool-id]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-drawing-tool-id"))),
    ["crosshair", "dotCursor", "cursor", "highlighter", "eraser"],
    "cursor tools follow the TradingView order",
  );
  assert.match(await cursorFlyout.locator('[data-drawing-tool-id="eraser"]').getAttribute("class"), /border-t/, "eraser is separated from cursor tools");
  await page.locator("body").click({ position: { x: 500, y: 40 } });

  const fibMenuButton = toolbar.getByRole("button", { name: "江恩和斐波那契工具 menu" });
  await fibMenuButton.click();
  const fibFlyout = page.locator('body > [data-chart-ui][style*="left"]');
  await fibFlyout.waitFor({ state: "visible" });
  assert.deepEqual(
    await fibFlyout.locator("div[class*='uppercase']").allTextContents(),
    ["斐波那契", "江恩"],
    "Fibonacci and Gann sections have separate localized headings",
  );
  const fibRows = fibFlyout.locator("[data-drawing-tool-id]");
  assert.deepEqual(
    await fibRows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-drawing-tool-id"))),
    ["fibRetracement", "fibExtension", "fibChannel", "fibTimeZone", "fibSpeedFan", "trendFibTime", "fibCircles", "fibSpiral", "fibSpeedArcs", "fibWedge", "pitchfan", "gannBox", "gannSquareFixed", "gannSquare", "gannFan"],
    "Fibonacci and Gann tools retain TradingView order",
  );
  const fibIcons = await fibRows.evaluateAll((nodes) => nodes.map((node) => node.querySelector("svg")?.outerHTML));
  assert.equal(new Set(fibIcons).size, 15, "every Fibonacci and Gann row has its own line-art glyph");
  assert.deepEqual(
    await fibRows.evaluateAll((nodes) => nodes.map((node) => node.textContent?.replace(/\s+/g, " ").trim())),
    ["斐波那契回撤Alt + F", "斐波那契趋势扩展", "斐波那契通道", "斐波那契时区", "斐波那契速度阻力扇", "斐波那契趋势时间", "斐波那契圈", "斐波那契螺旋", "斐波那契速度阻力弧", "斐波那契楔形", "倾斜扇形", "江恩箱", "固定江恩正方", "江恩正方", "江恩扇"],
    "Fibonacci and Gann names match the TradingView Chinese menu",
  );
  console.log(JSON.stringify({ service: service.projectRoot, viewport: 1440, metrics, activeGroupColor, idleGroupColor, selectedColor, selectedIconColor }));
} finally {
  await browser.close();
}
