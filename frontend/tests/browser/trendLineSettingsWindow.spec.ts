import { expect, test } from "@playwright/test";
import { stubDogeMarketData, switchToDoge } from "./marketDataStubs";
import { gotoMarketLens } from "./marketLensFixture";
import {
  VIEWPORT,
  dialogBox,
  drawingSnapshot,
  openTrendlineSettings,
  pinChineseUi,
  selectTab,
} from "./trendLineSettingsHelpers";

/**
 * Window-level contract for the trendline object-settings dialog.
 *
 * Per-tab content and option-by-option interaction live in
 * trendLineSettingsTabs.spec.ts; this file owns the chrome (size, frame,
 * header/footer metrics) and the style-panel inventory, including the rows that
 * TradingView does NOT have and that must stay deleted.
 */

const CHART_URL = "/";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await pinChineseUi(page);
  await stubDogeMarketData(page);
  await gotoMarketLens(page, CHART_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest));
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  await switchToDoge(page);
  await page.evaluate(() => window.__drawingInteractionTest!.clear());
});

test.afterEach(async ({ page }) => {
  if (await page.locator(".popover-panel.fixed").count()) await page.mouse.click(5, 5);
  const dialog = page.getByRole("dialog");
  if (await dialog.count()) {
    const cancel = dialog.getByRole("button", { name: /^(Cancel|取消)$/ });
    if (await cancel.count()) await cancel.click();
  }
  if (await page.evaluate(() => Boolean(window.__drawingInteractionTest))) {
    await page.evaluate(() => window.__drawingInteractionTest!.clear());
  }
});

test("弹窗外观：378×596、无描边双框、header 56 / footer 50", async ({ page }) => {
  const { dialog } = await openTrendlineSettings(page);
  await selectTab(dialog, "样式");

  const box = await dialogBox(dialog);
  expect(Math.round(box.width)).toBe(378);
  expect(Math.round(box.height)).toBe(596);
  await expect(dialog).toHaveCount(1);

  // The old build drew a second dark frame; TV has one soft shadow only.
  const frame = await dialog.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      borderWidths: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
      radius: style.borderTopLeftRadius,
      shadow: style.boxShadow,
      background: style.backgroundColor,
    };
  });
  expect(frame.borderWidths).toEqual(["0px", "0px", "0px", "0px"]);
  // Rounded, but the exact value is the container token's business; this spec
  // guards the frame (no border, real shadow, opaque surface), not the radius.
  expect(frame.radius).not.toBe("0px");
  expect(frame.shadow).not.toBe("none");
  expect(frame.background).not.toBe("rgba(0, 0, 0, 0)");

  // Header and footer are fixed-height bands, matching the measured TV dialog.
  const header = dialog.locator("[data-dialog-header]");
  await expect(header).toHaveCount(1);
  const headerBox = await header.boundingBox();
  expect(Math.round(headerBox!.height)).toBe(56);

  const footer = dialog.locator("[data-dialog-footer]");
  await expect(footer).toHaveCount(1);
  const footerBox = await footer.boundingBox();
  expect(Math.round(footerBox!.height)).toBe(50);
  // The footer band is flush with the window edge; the 17px TV inset lives
  // inside it as padding, so the buttons sit 17px above the bottom.
  expect(Math.round(box.y + box.height - (footerBox!.y + footerBox!.height))).toBe(0);

  const footerLabels = [/^(模板|Template)$/, /^(取消|Cancel)$/, /^(确定|确认|OK|Confirm)$/];
  for (const label of footerLabels) {
    await expect(footer.getByRole("button", { name: label })).toBeVisible();
  }
  const centers = await Promise.all(
    footerLabels.map(async (label) => {
      const b = await footer.getByRole("button", { name: label }).boundingBox();
      return b ? Math.round(b.y + b.height / 2) : Number.NaN;
    }),
  );
  expect(Math.max(...centers) - Math.min(...centers), "footer buttons share one baseline").toBeLessThanOrEqual(2);

  // The 17px bottom padding is the design token; flex centring can put the
  // 34px button half a pixel off it, so allow 1px of sub-pixel slack.
  const confirmBox = await footer.getByRole("button", { name: /^(确定|确认|OK|Confirm)$/ }).boundingBox();
  const bottomInset = box.y + box.height - (confirmBox!.y + confirmBox!.height);
  expect(Math.abs(bottomInset - 17), `confirm button bottom inset was ${bottomInset}`).toBeLessThanOrEqual(1);
});

test("样式页字段与 TV 一致，已删除的端点/中心点尺寸行不得回归", async ({ page }) => {
  const { dialog } = await openTrendlineSettings(page);
  await selectTab(dialog, "样式");

  // Line row: one 75x34 colour-with-thickness control, as measured in TV.
  await expect(dialog.getByRole("button", { name: "Color with thickness" })).toHaveCount(1);
  const swatchBox = await dialog.getByRole("button", { name: "Color with thickness" }).boundingBox();
  expect(Math.round(swatchBox!.width)).toBe(75);
  expect(Math.round(swatchBox!.height)).toBe(34);

  for (const label of ["延伸", "统计数据", "统计位置"]) {
    await expect(dialog.getByRole("button", { name: label })).toHaveCount(1);
  }
  for (const label of ["中点", "价格标签", "始终显示统计信息"]) {
    await expect(dialog.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByText("信息", { exact: true })).toBeVisible();
  expect(await dialog.getByRole("checkbox").count(), "style tab exposes three checkboxes").toBe(3);

  // TV keeps the two endpoint-style buttons; what it does NOT have is the old
  // 1-10px endpoint/midpoint size ladder and native selects.
  await expect(dialog.getByRole("button", { name: "Start point style" })).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "End point style" })).toHaveCount(1);
  await expect(dialog.getByRole("option", { name: /^10px$/ })).toHaveCount(0);
  expect(await dialog.locator("select").count(), "native selects are gone").toBe(0);

  // Extend still opens a real TvSelect menu (not an inline <select>).
  await dialog.getByRole("button", { name: "延伸" }).click();
  const extendMenu = page.locator(".popover-panel.fixed").last();
  await expect(extendMenu).toBeVisible();
  expect(await extendMenu.getByRole("menuitem").count()).toBeGreaterThanOrEqual(2);
  await page.mouse.click(5, 5);
  await expect(extendMenu).toHaveCount(0);
});

test("模板菜单可打开；确认提交草稿并关闭", async ({ page }) => {
  const { dialog, original } = await openTrendlineSettings(page);
  await selectTab(dialog, "样式");

  await dialog.getByRole("button", { name: /^(模板|Template)$/ }).click();
  await expect(dialog.getByRole("button", { name: /^(另存为模板|Save as template)/ })).toBeVisible();
  // The template popover is in-flow (not the fixed kind), so close it by
  // toggling its own trigger instead of clicking the page.
  await dialog.getByRole("button", { name: /^(模板|Template)$/ }).click();

  await dialog.getByRole("button", { name: "Color with thickness" }).click();
  const popover = page.locator(".popover-panel.fixed").last();
  await expect(popover).toBeVisible();
  await popover.getByRole("button", { name: "4px", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].lineWidth).toBe(4);
  await page.mouse.click(5, 5);

  await dialog.getByRole("button", { name: /^(确定|确认|OK|Confirm)$/ }).click();
  await expect(dialog).toHaveCount(0);
  const committed = (await drawingSnapshot(page)).drawings.find((item) => item.id === original.id);
  expect(committed?.lineWidth, "confirm keeps the edited width").toBe(4);
});
