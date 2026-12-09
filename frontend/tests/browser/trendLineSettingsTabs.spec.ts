import { expect, test } from "@playwright/test";
import { stubDogeMarketData, switchToDoge } from "./marketDataStubs";
import { gotoMarketLens } from "./marketLensFixture";
import {
  VIEWPORT,
  dialogBox,
  drawingSnapshot,
  openSelect,
  openTrendlineSettings,
  pinChineseUi,
  selectTab,
} from "./trendLineSettingsHelpers";

const CHART_URL = "/";

// TradingView measurements (2026-11-14 probe of the live dialog):
// style 378x596, text 378x414, coordinates 378x311, visibility 431x598.
// All four share the same top edge and the same LEFT edge: widening grows
// right instead of re-centring.
const TAB_GEOMETRY = {
  "样式": { width: 378, height: 596 },
  "文本": { width: 378, height: 414 },
  "坐标": { width: 378, height: 311 },
  "可见范围": { width: 431, height: 598 },
} as const;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  // Pin the UI language: the labels asserted here are the zh translations.
  await pinChineseUi(page);
  await stubDogeMarketData(page);
  await gotoMarketLens(page, CHART_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest));
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  await switchToDoge(page);
  await page.evaluate(() => window.__drawingInteractionTest!.clear());
});

test.afterEach(async ({ page }) => {
  // A leftover select/colour popover owns a full-screen backdrop that would
  // swallow the Cancel click, so dismiss it first.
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

test("每个 tab 的尺寸与 TV 一致，且左边缘/顶边固定", async ({ page }) => {
  const { dialog } = await openTrendlineSettings(page);
  const anchorRef = await dialogBox(dialog);

  for (const [label, expected] of Object.entries(TAB_GEOMETRY) as [keyof typeof TAB_GEOMETRY, { width: number; height: number }][]) {
    await selectTab(dialog, label);
    await expect.poll(async () => Math.round((await dialogBox(dialog)).width)).toBe(expected.width);
    const box = await dialogBox(dialog);
    expect(Math.round(box.height), `${label} height`).toBe(expected.height);
    expect(Math.round(box.x), `${label} keeps the left edge`).toBe(Math.round(anchorRef.x));
    expect(Math.round(box.y), `${label} keeps the top edge`).toBe(Math.round(anchorRef.y));
  }

  // The underline is a single sliding element, not a per-tab border.
  await selectTab(dialog, "可见范围");
  const indicator = dialog.locator("[data-tab-indicator]");
  await expect(indicator).toHaveCount(1);
  const transition = await indicator.evaluate((element) => getComputedStyle(element).transition);
  expect(transition).toContain("left");
  expect(transition).toContain("width");
  const tabBox = await dialog.getByRole("tab", { name: "可见范围" }).boundingBox();
  expect(tabBox).not.toBeNull();
  // The underline slides: poll until it settles on the tab rather than reading
  // the mid-transition frame.
  await expect.poll(async () => {
    const box = await indicator.boundingBox();
    if (!box) return Number.NaN;
    return Math.max(Math.abs(box.x - tabBox!.x), Math.abs(box.width - tabBox!.width));
  }, { timeout: 3_000 }).toBeLessThanOrEqual(1);
});

test("文本 tab：字号/对齐菜单真实点选并写入对象，取消可回滚", async ({ page }) => {
  const { dialog, original } = await openTrendlineSettings(page);
  await selectTab(dialog, "文本");

  // No TV-less fields: only the colour swatch, font size, B/I, textarea and two selects.
  await expect(dialog.getByRole("textbox")).toHaveCount(1);

  const sizeTrigger = dialog.getByRole("button", { name: "字号" });
  const size = await openSelect(page, sizeTrigger);
  expect(size.labels, "font size ladder").toEqual(["10", "11", "12", "13", "14", "16", "18", "20", "24", "28", "32", "40"]);
  await size.menu.getByRole("menuitem", { name: "16", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].fontSize).toBe(16);

  const vAlignTrigger = dialog.getByRole("button", { name: "垂直对齐" });
  const vAlign = await openSelect(page, vAlignTrigger);
  expect(vAlign.labels).toEqual(["顶部", "中间", "底部"]);
  await vAlign.menu.getByRole("menuitem", { name: "中间", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].textVAlign).toBe("middle");

  const hAlignTrigger = dialog.getByRole("button", { name: "水平对齐" });
  const hAlign = await openSelect(page, hAlignTrigger);
  expect(hAlign.labels).toEqual(["左", "中心", "右"]);
  await hAlign.menu.getByRole("menuitem", { name: "左", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].textHAlign).toBe("left");

  await dialog.getByRole("button", { name: /^(Cancel|取消)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => {
    const current = (await drawingSnapshot(page)).drawings.find((item) => item.id === original.id);
    return { fontSize: current?.fontSize, textVAlign: current?.textVAlign, textHAlign: current?.textHAlign };
  }).toEqual({ fontSize: original.fontSize, textVAlign: original.textVAlign, textHAlign: original.textHAlign });
});

test("坐标 tab：每点只有价格与 K 线索引，步进与输入都会写回", async ({ page }) => {
  const { dialog, original } = await openTrendlineSettings(page);
  await selectTab(dialog, "坐标");

  const rows = dialog.locator("[data-coordinate-row]");
  await expect(rows).toHaveCount(original.points.length);
  // TV exposes exactly price + bar index; no Unix timestamp or date-time field.
  for (let index = 0; index < original.points.length; index += 1) {
    await expect(rows.nth(index).getByRole("textbox")).toHaveCount(2);
    await expect(rows.nth(index)).toContainText("#" + (index + 1) + "（价格，K线）");
  }
  expect(await page.locator('input[type="datetime-local"], input[type="date"]').count()).toBe(0);

  const firstPrice = Number(original.points[0].price);
  const firstTime = Number(original.points[0].time);
  const barIncrease = dialog.getByRole("button", { name: /#1.*bar index increase$/i });
  await barIncrease.click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points[0].time).toBeGreaterThan(firstTime);

  const priceInput = rows.first().getByRole("textbox").first();
  // Escape is a cancel: the discarded text must not reach the drawing.
  const typedButCancelled = Number((firstPrice + 25).toFixed(2));
  await priceInput.fill(String(typedButCancelled));
  await priceInput.press("Escape");
  await expect.poll(async () => Number(((await drawingSnapshot(page)).drawings[0].points[0].price).toFixed(2)))
    .not.toBe(typedButCancelled);

  const target = Number((firstPrice + 1).toFixed(2));
  await priceInput.fill(String(target));
  await priceInput.blur();
  await expect.poll(async () => Number(((await drawingSnapshot(page)).drawings[0].points[0].price).toFixed(2))).toBe(target);
});

test("可见范围 tab：勾选启用控件、滑块与数字框写回区间", async ({ page }) => {
  const { dialog } = await openTrendlineSettings(page);
  await selectTab(dialog, "可见范围");

  // TV shows ticks + six timeframe bands + Ranges (no "On chart" row, no sub-heading).
  await expect(dialog.locator("[data-visibility-band]")).toHaveCount(6);
  await expect(dialog).toContainText("ticks");
  await expect(dialog).toContainText("Ranges");
  await expect(dialog).toContainText("个月");

  const seconds = dialog.locator('[data-visibility-band="s"]');
  const secondsCheckbox = seconds.getByRole("checkbox");
  await expect(secondsCheckbox).toHaveAttribute("aria-checked", "false");
  await expect(seconds.getByRole("textbox").first()).toBeDisabled();
  await secondsCheckbox.click();
  await expect(secondsCheckbox).toHaveAttribute("aria-checked", "true");
  await expect(seconds.getByRole("textbox").first()).toBeEnabled();

  const endInput = seconds.getByRole("textbox").nth(1);
  await endInput.fill("45");
  await endInput.blur();
  await expect.poll(async () => {
    const band = (await drawingSnapshot(page)).drawings[0].intervalVisibility?.ranges?.find((range) => range.unit === "s");
    return band?.to;
  }).toBe(45);

  await seconds.getByRole("slider").nth(1).focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => {
    const band = (await drawingSnapshot(page)).drawings[0].intervalVisibility?.ranges?.find((range) => range.unit === "s");
    return band?.to;
  }).toBe(44);

  // Pointer drag must reach both ends: the handle centre, not the raw track
  // edge, is the 0%/100% position.
  const track = seconds.locator("[data-band-slider]");
  const handle = seconds.getByRole("slider").nth(1);
  const handleBox = await handle.boundingBox();
  const trackBox = await track.boundingBox();
  expect(handleBox).not.toBeNull();
  expect(trackBox).not.toBeNull();
  const readTo = async () => {
    const row = (await drawingSnapshot(page)).drawings[0].intervalVisibility?.ranges?.find((range) => range.unit === "s");
    return row?.to;
  };
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(trackBox!.x + trackBox!.width + 30, handleBox!.y + handleBox!.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(readTo, { message: "dragging past the right edge clamps to the max" }).toBe(59);

  await page.mouse.move(trackBox!.x + trackBox!.width - 6, handleBox!.y + handleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(trackBox!.x - 30, handleBox!.y + handleBox!.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(readTo, { message: "dragging past the left edge clamps to the min" }).toBe(1);

  await secondsCheckbox.click();
  await expect(secondsCheckbox).toHaveAttribute("aria-checked", "false");
});

test("样式 tab：颜色/厚度/线型/复选框真实点开并写回，取消整体回滚", async ({ page }) => {
  const { dialog, original } = await openTrendlineSettings(page);
  await selectTab(dialog, "样式");

  // TV's trendline line row is ONE "colour + thickness" control whose popover
  // holds the palette, the 1-4px ladder and the three line styles.
  await dialog.getByRole("button", { name: "Color with thickness" }).click();
  const popover = page.locator(".popover-panel.fixed").last();
  await expect(popover).toBeVisible();

  const thickness = await popover.getByRole("button", { name: /^\d+px$/ }).evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label")),
  );
  expect(thickness).toEqual(["1px", "2px", "3px", "4px"]);

  const styles = await popover.getByRole("button", { name: /^(Line|Dashed line|Dotted line)$/ }).evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label")),
  );
  expect(styles).toEqual(["Line", "Dashed line", "Dotted line"]);

  await popover.getByRole("button", { name: "4px", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].lineWidth).toBe(4);

  await popover.getByRole("button", { name: "Dashed line", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].lineStyle).toBe("dashed");

  const palette = await popover.locator("button[aria-label^='#']").evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label")),
  );
  expect(palette.length, "palette must expose real colour buttons").toBeGreaterThan(0);
  const target = palette.find((color) => color?.toLowerCase() !== original.color.toLowerCase())!;
  expect(target).toBeTruthy();
  await popover.getByRole("button", { name: target, exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].color.toLowerCase()).toBe(target.toLowerCase());

  // The popover stays open while picking (TV behaves the same); dismiss it via
  // its backdrop before touching the rest of the dialog.
  await page.mouse.click(5, 5);
  await expect(popover).toHaveCount(0);

  // First Style checkbox toggles a real drawing field.
  const firstCheckbox = dialog.getByRole("checkbox").first();
  const initialChecked = await firstCheckbox.getAttribute("aria-checked");
  await firstCheckbox.click();
  await expect(firstCheckbox).toHaveAttribute("aria-checked", initialChecked === "true" ? "false" : "true");

  await dialog.getByRole("button", { name: /^(Cancel|取消)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => {
    const current = (await drawingSnapshot(page)).drawings.find((item) => item.id === original.id);
    return {
      lineWidth: current?.lineWidth,
      lineStyle: current?.lineStyle,
      color: current?.color?.toLowerCase(),
      showMidpoint: current?.showMidpoint,
    };
  }).toEqual({
    lineWidth: original.lineWidth,
    lineStyle: original.lineStyle,
    color: original.color.toLowerCase(),
    showMidpoint: original.showMidpoint,
  });
});
