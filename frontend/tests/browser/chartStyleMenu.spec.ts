import { expect, test } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";
import { pinChineseUi } from "./trendLineSettingsHelpers";

const CHART_URL = "/?chartFixture=300&chartFixtureTail=120";

// Current TradingView A1 measurement (2026-11-17): the style menu lists
// 21 entries in six groups, with a 264px surface, 40px rows, and 13px dividers.
const EXPECTED_ORDER = [
  "bars",
  "candles",
  "hollowCandles",
  "volumeCandles",
  "line",
  "lineWithMarkers",
  "stepLine",
  "area",
  "hlcArea",
  "baseline",
  "columns",
  "highLow",
  "volumeFootprint",
  "timePriceOpportunity",
  "sessionVolumeProfile",
  "heikinAshi",
  "renko",
  "lineBreak",
  "kagi",
  "pointAndFigure",
  "range",
] as const;

const MEMBERSHIP_LOCKED = [
  "volumeCandles",
  "volumeFootprint",
  "timePriceOpportunity",
  "sessionVolumeProfile",
] as const;

const NOT_IMPLEMENTED: string[] = [];

const CORE_STYLE_CASES = [
  { id: "candles", label: "K线图", overlay: false },
  { id: "hollowCandles", label: "空心K线图", overlay: false },
  { id: "bars", label: "美国线", overlay: true },
  { id: "heikinAshi", label: "平均K线图", overlay: true },
  { id: "line", label: "线形图", overlay: true },
  { id: "area", label: "面积图", overlay: true },
  { id: "baseline", label: "基准线", overlay: true },
  { id: "columns", label: "柱状图", overlay: true },
] as const;

const ADDITIONAL_RENDERABLE_STYLE_CASES = [
  { id: "lineWithMarkers", label: "带标记线", overlay: true },
  { id: "stepLine", label: "阶梯线", overlay: true },
  { id: "hlcArea", label: "HLC区域", overlay: true },
  { id: "highLow", label: "高-低", overlay: true },
  { id: "range", label: "范围图", overlay: true },
  { id: "pointAndFigure", label: "点数图", overlay: true },
] as const;

test.beforeEach(async ({ page }) => {
  await pinChineseUi(page);
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, CHART_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  await expect(page.locator('[data-toolbar-control="chart-style"]')).toBeVisible({
    timeout: 45_000,
  });
});

async function openStyleMenu(page: import("@playwright/test").Page) {
  await page.locator('[data-toolbar-control="chart-style"]').click();
  await expect(page.locator("[data-chart-style-menu]")).toBeVisible();
}

test("style group keeps the active shortcut, reference chevron, and separators", async ({ page }) => {
  const trigger = page.locator('[data-toolbar-control="chart-style"]');
  const caret = trigger.locator("[data-chart-style-caret]");
  await page.evaluate(() => localStorage.setItem("marketlens.chart-style-favorites.v1", "[]"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  await expect(trigger).toBeVisible({ timeout: 45_000 });
  await expect(caret).toHaveCount(0);
  const singleStyleWidth = await trigger.evaluate((node) => node.getBoundingClientRect().width);
  expect(singleStyleWidth).toBeCloseTo(38, 0);

  // With a single visible style, its icon is the menu trigger and TV omits the
  // separate chevron slot. Adding one favourite creates a sibling shortcut.
  await trigger.click();
  await expect(page.locator("[data-chart-style-menu]")).toBeVisible();
  await page.locator('[data-chart-style="bars"] [data-chart-style-star]').click();
  await expect(caret).toBeVisible();
  await expect(page.locator('[data-quick-chart-style="candles"]')).toBeVisible();
  await expect(page.locator('[data-quick-chart-style="candles"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const indicatorCaret = page.locator('[data-toolbar-control="indicators"] [data-indicator-menu-caret]');
  await expect(indicatorCaret).toBeVisible();
  await expect(indicatorCaret).toHaveAttribute("width", "8");
  await expect(indicatorCaret).toHaveAttribute("height", "4");

  const geometry = await trigger.evaluate((node) => {
    const triggerBox = node.getBoundingClientRect();
    const caretBox = node.querySelector("[data-chart-style-caret]")!.getBoundingClientRect();
    const dropdownRoot = node.parentElement?.parentElement;
    const divider = dropdownRoot?.nextElementSibling;
    const dividerBox = divider?.getBoundingClientRect();
    const quickRow = document.querySelector("[data-quick-chart-styles]");
    const leadingDivider = quickRow?.parentElement?.firstElementChild;
    return {
      trigger: { width: triggerBox.width, height: triggerBox.height },
      caret: { width: caretBox.width, height: caretBox.height },
      divider: divider?.matches("[data-toolbar-divider]")
        ? { width: dividerBox?.width, height: dividerBox?.height }
        : null,
      leadingDivider: leadingDivider?.matches("[data-toolbar-divider]") ?? false,
    };
  });

  expect(geometry.trigger.width).toBeCloseTo(24, 0);
  expect(geometry.trigger.height).toBeCloseTo(38, 0);
  expect(geometry.caret.width).toBeCloseTo(8, 0);
  expect(geometry.caret.height).toBeCloseTo(4, 0);
  expect(geometry.divider).not.toBeNull();
  expect(geometry.divider!.height).toBeCloseTo(22, 0);
  expect(geometry.leadingDivider).toBe(true);
});

test("style menu lists all 21 TV styles in the measured group order", async ({ page }) => {
  await openStyleMenu(page);

  const menu = page.locator("[data-chart-style-menu]");
  const panel = page.locator("[data-dropdown-portal]");
  const rows = menu.locator("[data-chart-style]");
  await expect(rows).toHaveCount(21);
  await expect(panel).toHaveCSS("overflow-y", "auto");
  const panelMetrics = await panel.evaluate((node) => ({
    clientHeight: node.clientHeight,
    scrollHeight: node.scrollHeight,
  }));
  expect(panelMetrics.scrollHeight).toBeGreaterThan(panelMetrics.clientHeight);
  await panel.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(rows.last()).toBeInViewport();
  const bottomRowBounds = await rows.last().boundingBox();
  const panelBounds = await panel.boundingBox();
  const finalScroll = await panel.evaluate((node) => ({
    scrollTop: node.scrollTop,
    maxScrollTop: node.scrollHeight - node.clientHeight,
  }));
  expect(bottomRowBounds).not.toBeNull();
  expect(panelBounds).not.toBeNull();
  expect(bottomRowBounds!.y).toBeGreaterThanOrEqual(panelBounds!.y);
  expect(bottomRowBounds!.y + bottomRowBounds!.height).toBeLessThanOrEqual(
    panelBounds!.y + panelBounds!.height,
  );
  expect(finalScroll.scrollTop).toBeCloseTo(finalScroll.maxScrollTop, 0);
  const rangePath = rows.last().locator("svg path");
  await expect(rangePath).toHaveAttribute("fill", "none");
  await expect(rangePath).toHaveAttribute("stroke", "currentColor");
  await expect(rangePath).toHaveAttribute(
    "d",
    "M10.5 9v12M7 18.5h3.5M14 9.5h-3.5M19.5 3v12M16 6.5h3.5M23 14.5h-3.5M18.5 19.5h2a1 1 0 1 0 0-2h-2V22v-2.5zM21.5 22L20 19.5",
  );
  // Five dividers separate the six measured groups.
  await expect(menu.locator("[data-chart-style-divider]")).toHaveCount(5);

  const order = await rows.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.chartStyle),
  );
  assertDeepEqual(order, [...EXPECTED_ORDER]);

  // TV renders rows 40px tall with a 6px container inset.
  const rowBox = await rows.first().boundingBox();
  expect(rowBox?.height).toBeCloseTo(40, 0);

  const triggerBox = await page.locator('[data-toolbar-control="chart-style"]').boundingBox();
  const panelBox = await page.locator('[data-dropdown-portal]').filter({ has: menu }).boundingBox();
  expect(panelBox!.y - (triggerBox!.y + triggerBox!.height)).toBeCloseTo(0, 0);
});

test("membership-locked and unimplemented styles are grayed and inert", async ({ page }) => {
  await openStyleMenu(page);

  const menu = page.locator("[data-chart-style-menu]");
  const disabled = menu.locator("[data-chart-style][aria-disabled='true']");
  await expect(disabled).toHaveCount(MEMBERSHIP_LOCKED.length + NOT_IMPLEMENTED.length);

  for (const id of MEMBERSHIP_LOCKED) {
    const row = menu.locator(`[data-chart-style="${id}"]`);
    await expect(row).not.toHaveAttribute("title");
    // Grayed rows keep the muted text colour instead of the ink colour.
    const color = await row.evaluate((node) => getComputedStyle(node).color);
    expect(color).not.toBe("rgb(13, 20, 38)");
  }

  for (const id of NOT_IMPLEMENTED) {
    const row = menu.locator(`[data-chart-style="${id}"]`);
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(row).toHaveAttribute("title", /尚未支持/);
  }

  // Clicking an inert row neither applies the style nor closes the menu. The
  // aria-disabled row makes Playwright's own actionability check refuse a
  // normal click — which is the intended semantics — so force the probe click.
  await menu.locator('[data-chart-style="volumeFootprint"]').click({ force: true });
  await expect(menu).toBeVisible();
  const applied = await page.evaluate(
    () => JSON.parse(window.localStorage.getItem("marketlens.chart-settings.v1") ?? "{}"),
  );
  expect(JSON.stringify(applied)).not.toContain("volumeFootprint");
});

test("membership-locked rows keep their star inert", async ({ page }) => {
  await openStyleMenu(page);

  const menu = page.locator("[data-chart-style-menu]");
  const row = menu.locator('[data-chart-style="volumeFootprint"]');
  await expect(row).toHaveAttribute("aria-disabled", "true");
  const star = row.locator("[data-chart-style-star]");
  // Disabled rows are greyed but their star must not create favourites for a
  // style the account cannot render.
  await star.click({ force: true });
  await expect(star).toHaveAttribute("aria-pressed", "false");
  const stored = await page.evaluate(() =>
    window.localStorage.getItem("marketlens.chart-style-favorites.v1"),
  );
  expect(stored ?? "").not.toContain("volumeFootprint");
  await expect(menu).toBeVisible();
});

test("selected row uses the measured TV highlight and Escape or outside click closes the menu", async ({ page }) => {
  await openStyleMenu(page);

  const menu = page.locator("[data-chart-style-menu]");
  // The persisted default style is candles; TV highlights the active row with
  // rgb(34,34,34) background and white text.
  const active = menu.locator("[data-chart-style='candles']");
  await expect(active).toHaveAttribute("aria-checked", "true");
  const styles = await active.evaluate((node) => {
    const computed = getComputedStyle(node);
    return { background: computed.backgroundColor, color: computed.color };
  });
  expect(styles.background).toBe("rgb(34, 34, 34)");
  expect(styles.color).toBe("rgb(255, 255, 255)");

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // Re-open and dismiss by clicking the chart canvas outside the portal.
  await openStyleMenu(page);
  const chartRoot = page.getByTestId("price-chart-root");
  const chartBox = await chartRoot.boundingBox();
  expect(chartBox).not.toBeNull();
  await page.mouse.click(
    chartBox!.x + chartBox!.width * 0.75,
    chartBox!.y + chartBox!.height * 0.5,
  );
  await expect(menu).toBeHidden();
});

test("starring a style persists without reordering the menu", async ({ page }) => {
  await openStyleMenu(page);

  const menu = page.locator("[data-chart-style-menu]");
  const barsRow = menu.locator("[data-chart-style='bars']");
  const star = barsRow.locator("[data-chart-style-star]");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  // TV measured behaviour: starring must not reorder or close the menu.
  const order = await menu.locator("[data-chart-style]").evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.chartStyle),
  );
  assertDeepEqual(order, [...EXPECTED_ORDER]);
  await expect(menu).toBeVisible();

  // Starring is a mark, not a selection: the applied style must still be the
  // persisted default (candles), otherwise the star would silently switch the
  // chart and look like the click "did nothing" on the row.
  const appliedStyle = await page.evaluate(() => {
    const raw = window.localStorage.getItem("marketlens.chart-settings.v1");
    return raw ? JSON.parse(raw).symbol?.style : undefined;
  });
  expect(appliedStyle).not.toBe("bars");
  await expect(menu.locator("[data-chart-style='candles']")).toHaveAttribute(
    "aria-checked",
    "true",
  );

  const stored = await page.evaluate(() =>
    window.localStorage.getItem("marketlens.chart-style-favorites.v1"),
  );
  expect(stored).toContain("bars");

  // The mark survives a reload.
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  await expect(page.locator('[data-toolbar-control="chart-style"]')).toBeVisible({
    timeout: 45_000,
  });
  await openStyleMenu(page);
  await expect(
    page
      .locator("[data-chart-style='bars']")
      .locator("[data-chart-style-star]"),
  ).toHaveAttribute("aria-pressed", "true");

  // Clicking the filled star again clears the mark and persists the empty list.
  await page.locator("[data-chart-style='bars'] [data-chart-style-star]").click();
  await expect(
    page.locator("[data-chart-style='bars'] [data-chart-style-star]"),
  ).toHaveAttribute("aria-pressed", "false");
  const cleared = await page.evaluate(() =>
    window.localStorage.getItem("marketlens.chart-style-favorites.v1"),
  );
  expect(cleared).not.toContain("bars");
});

test("fixed fixture renders the 8 core menu items and switches all renderable styles", async ({ page }) => {
  await page.waitForFunction(
    () => (window.__chartInteractionTest?.snapshot().candleCount ?? 0) > 0,
    { timeout: 30_000 },
  );
  const initialSnapshot = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const baselineSeriesCount = initialSnapshot.paneSeriesPointCounts[0]?.length ?? 1;

  // Verify the 8 core A2/A4 menu items expose their icon, Chinese label, and enabled state.
  await openStyleMenu(page);
  const menu = page.locator("[data-chart-style-menu]");
  for (const item of CORE_STYLE_CASES) {
    const row = menu.locator(`[data-chart-style="${item.id}"]`);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeVisible();
    await expect(row).not.toHaveAttribute("aria-disabled", "true");
    await expect(row).toHaveAttribute("title", item.label);
    await expect(row).toContainText(item.label);
    await expect(row.locator("svg path").first()).toBeAttached();
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  const renderableCases = [
    ...CORE_STYLE_CASES.filter((item) => item.id !== "candles"),
    ...ADDITIONAL_RENDERABLE_STYLE_CASES,
    CORE_STYLE_CASES[0],
  ];

  const trigger = page.locator('[data-toolbar-control="chart-style"]');
  for (const item of renderableCases) {
    await openStyleMenu(page);
    const targetRow = menu.locator(`[data-chart-style="${item.id}"]`);
    await targetRow.scrollIntoViewIfNeeded();
    await targetRow.click();
    await expect(menu).toBeHidden();

    // Toolbar trigger updates its active accessible name, tooltip, and persisted setting.
    await expect(trigger).toHaveAttribute("aria-label", item.label);
    await expect(trigger).toHaveAttribute("title", item.label);
    await expect.poll(async () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem("marketlens.chart-settings.v1");
        return raw ? JSON.parse(raw).symbol?.style : undefined;
      }),
    ).toBe(item.id);

    // Runtime series count reflects main-series styles vs mounted overlay styles.
    const expectedSeriesCount = item.overlay ? baselineSeriesCount + 1 : baselineSeriesCount;
    await expect.poll(async () =>
      page.evaluate(
        () => window.__chartInteractionTest?.snapshot().paneSeriesPointCounts[0]?.length ?? 0,
      ),
    ).toBe(expectedSeriesCount);

    if (item.id === "baseline") {
      await expect.poll(async () =>
        page.evaluate(() => window.__chartInteractionTest?.snapshot().baselineBaseValue ?? null),
      ).not.toBeNull();
    }

    // Re-open the menu to verify selected state and mutual exclusion on radio items.
    await openStyleMenu(page);
    const selectedRow = menu.locator(`[data-chart-style="${item.id}"]`);
    await selectedRow.scrollIntoViewIfNeeded();
    await expect(selectedRow).toHaveAttribute("aria-checked", "true");
    const activeColors = await selectedRow.evaluate((node) => {
      const computed = getComputedStyle(node);
      return { background: computed.backgroundColor, color: computed.color };
    });
    expect(activeColors.background).toBe("rgb(34, 34, 34)");
    expect(activeColors.color).toBe("rgb(255, 255, 255)");
    await expect(menu.locator('[data-chart-style][aria-checked="true"]')).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
});

function assertDeepEqual(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `mismatch:\nactual:   ${JSON.stringify(actual)}\nexpected: ${JSON.stringify(expected)}`,
    );
  }
}

test("crosshair long press shows candle values only while enabled and held", async ({ page }) => {
  const menu = page.getByRole("button", { name: "光标 ▾", exact: true });
  const toggle = page.getByRole("switch", { name: "长按时显示数值工具提示" });
  const tip = page.getByTestId("chart-value-tooltip");
  await expect(page.getByRole("button", { name: "十字光标", exact: true })).toHaveAttribute("aria-pressed", "true");
  await menu.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await menu.click();

  const rect = await page.getByTestId("price-chart-root").boundingBox();
  if (!rect) throw new Error("chart plot is not visible");
  const holdPlot = async () => {
    await page.mouse.move(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5);
    await page.mouse.down();
  };

  await holdPlot();
  try {
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(/开盘: \d[\d.]*最高: \d[\d.]*最低: \d[\d.]*收盘: \d[\d.]*/);
  } finally {
    await page.mouse.up();
  }
  await expect(tip).toBeHidden();

  await menu.click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await menu.click();
  await holdPlot();
  try {
    // A hidden assertion alone could pass before the long-press timer fires.
    await page.waitForTimeout(750);
    await expect(tip).toBeHidden();
  } finally {
    await page.mouse.up();
  }
});

test("plot context menu has no drag header and reset is its first action", async ({ page }) => {
  const box = await page.getByTestId("price-chart-root").boundingBox();
  if (!box) throw new Error("chart plot is not visible");
  await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.46, { button: "right" });
  const menu = page.locator('[data-plot-context-menu][role="menu"]');
  await expect(menu.locator("[data-chart-popup-drag-handle]")).toHaveCount(0);
  await expect(menu.getByRole("menuitem").first()).toContainText("重置图表视图");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("guest saves and reopens a named local layout after reload", async ({ page }) => {
  const save = page.locator('[data-toolbar-control="save-layout"]');
  await page.getByRole("button", { name: "15分", exact: true }).click();
  await expect(save).toHaveText("未命名");
  await save.click();
  const dialog = page.getByRole("dialog", { name: "保存布局" });
  await dialog.getByRole("textbox").fill("回归测试布局");
  await dialog.getByRole("button", { name: "保存布局", exact: true }).click();
  await expect(save).toHaveText("回归测试布局");
  await page.getByRole("button", { name: "5分", exact: true }).click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "布局菜单", exact: true }).click();
  const menu = page.getByRole("menu", { name: "布局菜单", exact: true });
  await expect(menu).toContainText("最近用过");
  await menu.getByRole("menuitemradio", { name: /回归测试布局/ }).click();
  await expect(page.getByRole("button", { name: "15分", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(save).toHaveText("回归测试布局");
});
