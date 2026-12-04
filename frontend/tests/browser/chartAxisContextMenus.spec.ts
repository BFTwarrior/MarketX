import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";

async function axisCanvasPoint(page: Page, axis: "price" | "time", align: "center" | "bottom" = "center") {
  return page.evaluate((requestedAxis) => {
    const root = document.querySelector<HTMLElement>("[data-testid=price-chart-root]");
    if (!root) return null;
    const rootRect = root.getBoundingClientRect();
    const candidates = [...root.querySelectorAll("canvas")]
      .filter((canvas) => getComputedStyle(canvas).pointerEvents !== "none")
      .map((canvas) => ({ rect: canvas.getBoundingClientRect() }))
      .filter(({ rect }) => requestedAxis === "price"
        ? rect.width > 0 && rect.width <= 120 && rect.height > rootRect.height * 0.5 && rect.left >= rootRect.left + rootRect.width / 2
        : rect.width > rootRect.width * 0.5 && rect.height >= 20 && rect.height <= 40 && rect.bottom >= rootRect.bottom - 2);
    const target = candidates.at(-1)?.rect;
    if (!target) {
      // Lightweight Charts may render the price scale in a shared canvas whose
      // bounds include the plot after axis options change. The root edge is a
      // stable hit target because PriceChart routes context menus by axis width.
      return requestedAxis === "price"
        ? { x: rootRect.right - 8, y: rootRect.top + rootRect.height * 0.45 }
        : { x: rootRect.left + rootRect.width * 0.5, y: rootRect.bottom - 8 };
    }
    return { x: target.left + Math.min(target.width / 2, requestedAxis === "time" ? 100 : 40), y: target.top + target.height / 2 };
  }, axis);
}

test.describe("chart axis context menus", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(() => {
      const key = "marketlens.chart-settings.v1";
      localStorage.setItem("marketlens.chart-settings-migration.tradingview-defaults-v1", "complete");
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      settings.scales = {
        ...settings.scales,
        axisPosition: "right",
        priceLabelsVisible: true,
        mode: "normal",
      };
      localStorage.setItem(key, JSON.stringify(settings));
    });
    await page.route("**/api/push/**", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
    await expect(page.getByTestId("price-chart-root")).toBeVisible();
    await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  });

  test("price-axis menu matches TradingView order and exposes complete label and line groups", async ({ page }) => {
    const point = await axisCanvasPoint(page, "price");
    expect(point).not.toBeNull();
    await page.mouse.click(point!.x, point!.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Price axis actions" });
    await expect(menu).toBeVisible();
    const menuStyle = await menu.evaluate((element) => {
      const style = getComputedStyle(element);
      const firstRow = element.querySelector<HTMLElement>(":scope > button");
      return {
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        rowHeight: firstRow ? getComputedStyle(firstRow).height : null,
        rowFontSize: firstRow ? getComputedStyle(firstRow).fontSize : null,
      };
    });
    expect(menuStyle.fontFamily).toContain("Arial");
    expect(menuStyle.fontSize).toBe("13px");
    expect(menuStyle.rowHeight).toBe("34px");
    expect(menuStyle.rowFontSize).toBe("13px");
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    expect(Math.round(menuBox!.width)).toBe(236);
    await expect(menu.locator(":scope > div.bg-terminal-border")).toHaveCount(5);
    const resetScale = menu.getByRole("menuitem", { name: "Reset price scale", exact: true });
    await expect(resetScale.locator("xpath=following-sibling::div[contains(@class, 'bg-terminal-border')][1]")).toHaveCount(1);
    const moveScale = menu.getByRole("menuitem", { name: "Move scale to left", exact: true });
    await expect(moveScale.locator("xpath=following-sibling::div[contains(@class, 'bg-terminal-border')][1]")).toHaveCount(1);
    await expect(menu.locator(":scope > button").first().locator(".tv-menu-leading svg")).toHaveCount(1);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Auto (fit data to screen)" }).locator(".tv-menu-leading svg")).toHaveCount(1);
    await expect(menu.locator(":scope > button").first().locator(".tv-menu-trailing")).toHaveCSS("text-align", "right");
    await expect(page.locator(".chart-hud")).toHaveCSS("border-top-width", "0px");
    await expect(page.locator(".current-price-marker, [data-testid=current-price-marker]")).toHaveCount(1);
    const names = await menu.locator(":scope > button > .tv-menu-label").evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? ""));
    expect(names).toEqual([
      "Reset price scale", "Auto (fit data to screen)", "Lock price to bar ratio",
      "Scale price chart only", "Invert price scale", "Normal", "Percentage",
      "Indexed to 100", "Logarithmic", "Move scale to left", "Labels", "Lines",
      "Plus button", "More settings",
    ]);
    await menu.getByRole("menuitem", { name: "Labels", exact: true }).hover();
    const labels = page.getByRole("menu", { name: "Label options" });
    await expect(labels.getByRole("menuitemcheckbox")).toHaveCount(10);
    const labelsBox = await labels.boundingBox();
    expect(labelsBox).not.toBeNull();
    expect(Math.round(labelsBox!.width)).toBe(248);
    const labelNames = await labels.locator(":scope > button > span:last-child").evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? ""));
    expect(labelNames).toEqual([
      "Symbol name label", "Symbol latest price label", "Symbol previous close label",
      "Pre/post-market price labels", "High/low labels", "Bid and Ask labels",
      "Indicator and financial name labels", "Indicator and financial value labels",
      "Countdown to bar close", "Avoid overlapping labels",
    ]);
    await expect(labels.getByRole("menuitemcheckbox", { name: "Pre/post-market price labels" })).toBeDisabled();
    await expect(labels.getByRole("menuitemcheckbox", { name: "Indicator and financial name labels" })).toBeEnabled();
    await expect(labels.getByRole("menuitemcheckbox", { name: "Indicator and financial value labels" })).toBeEnabled();
    await menu.getByRole("menuitem", { name: "Lines", exact: true }).hover();
    const lines = page.getByRole("menu", { name: "Line options" });
    await expect(lines.getByRole("menuitemcheckbox")).toHaveCount(5);
    const lineNames = await lines.locator(":scope > button > span:last-child").evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? ""));
    expect(lineNames).toEqual([
      "Price line", "Previous close line", "Pre/post-market price lines", "High/low lines", "Bid and Ask lines",
    ]);
    await expect(lines.getByRole("menuitemcheckbox", { name: "Pre/post-market price lines" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Add at/ })).toBeVisible();
    await menu.getByRole("menuitemcheckbox", { name: "Plus button" }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.plusButtonVisible,
    )).toBe(false);
    await expect(page.getByRole("button", { name: /Add at/ })).toHaveCount(0);
  });

  test("indicator name and value labels persist through their TradingView menu controls", async ({ page }) => {
    const openLabels = async () => {
      const point = await axisCanvasPoint(page, "price");
      expect(point).not.toBeNull();
      await page.mouse.click(point!.x, point!.y, { button: "right" });
      const main = page.getByRole("menu", { name: "Price axis actions" });
      await main.getByRole("menuitem", { name: "Labels", exact: true }).hover();
      return page.getByRole("menu", { name: "Label options" });
    };

    const labels = await openLabels();
    await expect(labels.getByRole("menuitemcheckbox", { name: "Indicator and financial name labels" })).not.toBeChecked();
    await expect(labels.getByRole("menuitemcheckbox", { name: "Indicator and financial value labels" })).toBeChecked();
    await labels.getByRole("menuitemcheckbox", { name: "Indicator and financial value labels" }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.indicatorValuesVisible,
    )).toBe(false);

    const labelsAgain = await openLabels();
    await labelsAgain.getByRole("menuitemcheckbox", { name: "Indicator and financial name labels" }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.indicatorNamesVisible,
    )).toBe(true);
  });
  test("price-axis menu changes coordinate mode, side, labels, and opens settings", async ({ page }) => {
    const openPriceMenu = async () => {
      await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
      const point = await axisCanvasPoint(page, "price");
      expect(point).not.toBeNull();
      await page.mouse.click(point!.x, point!.y, { button: "right" });
      const menu = page.getByRole("menu", { name: "Price axis actions" });
      await expect(menu).toBeVisible();
      return menu;
    };

    const menu = await openPriceMenu();
    await expect(menu.getByRole("menuitem", { name: "More settings", exact: true })).toBeVisible();
    await menu.getByRole("menuitem", { name: "More settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: /Settings|设置/ });
    await expect(settings).toBeVisible();
    await settings.getByRole("button", { name: /Cancel|取消/ }).click();
    await expect(settings).toBeHidden();
    await expect(menu).toBeHidden();

    const reopened = await openPriceMenu();
    await reopened.getByRole("menuitemradio", { name: "Logarithmic", exact: true }).click();
    await expect(reopened).toBeHidden();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.mode,
    )).toBe("log");

    const base100Menu = await openPriceMenu();
    await base100Menu.getByRole("menuitemradio", { name: "Indexed to 100", exact: true }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.mode,
    )).toBe("base100");

    const scaleMenu = await openPriceMenu();
    await scaleMenu.getByRole("menuitemcheckbox", { name: "Scale price chart only", exact: true }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.scalePriceOnly,
    )).toBe(true);

    const labelsMenu = await openPriceMenu();
    const labelsTrigger = labelsMenu.getByRole("menuitem", { name: "Labels", exact: true });
    await labelsTrigger.hover();
    const labelOptions = page.getByRole("menu", { name: "Label options" });
    await expect(labelOptions).toBeVisible();
    const [labelTriggerBox, labelOptionsBox] = await Promise.all([labelsTrigger.boundingBox(), labelOptions.boundingBox()]);
    expect(labelTriggerBox).not.toBeNull();
    expect(labelOptionsBox).not.toBeNull();
    expect(labelOptionsBox!.x).toBeGreaterThanOrEqual(8);
    expect(labelOptionsBox!.x + labelOptionsBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width - 8);
    expect(labelOptionsBox!.y).toBeGreaterThanOrEqual(8);
    expect(labelOptionsBox!.y + labelOptionsBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 8);
    await labelOptions.hover();
    await expect(labelOptions).toBeVisible();
    await expect(labelOptions.getByRole("menuitemcheckbox", { name: "Symbol latest price label" })).toBeVisible();
    await labelOptions.getByRole("menuitemcheckbox", { name: "Symbol latest price label" }).click();
    await expect(page.getByTestId("current-price-marker")).toBeHidden();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.currentPriceMarkerVisible,
    )).toBe(false);

    const labelsAgain = await openPriceMenu();
    await labelsAgain.getByRole("menuitem", { name: "More settings", exact: true }).click();
    const labelsSettings = page.getByRole("dialog", { name: /Settings|设置/ });
    await expect(labelsSettings).toBeVisible();
    await labelsSettings.getByRole("checkbox", { name: "价格坐标标签" }).uncheck();
    await labelsSettings.locator("button").last().click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.priceLabelsVisible,
    )).toBe(false);

    const invertedMenu = await openPriceMenu();
    await invertedMenu.getByRole("menuitemcheckbox", { name: "Invert price scale", exact: true }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.scaleInverted,
    )).toBe(true);

    const lineMenu = await openPriceMenu();
    const linesTrigger = lineMenu.getByRole("menuitem", { name: "Lines", exact: true });
    await linesTrigger.hover();
    const lineOptions = page.getByRole("menu", { name: "Line options" });
    await expect(lineOptions).toBeVisible();
    const [lineTriggerBox, lineOptionsBox] = await Promise.all([linesTrigger.boundingBox(), lineOptions.boundingBox()]);
    expect(lineTriggerBox).not.toBeNull();
    expect(lineOptionsBox).not.toBeNull();
    expect(lineOptionsBox!.x).toBeGreaterThanOrEqual(8);
    expect(lineOptionsBox!.x + lineOptionsBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width - 8);
    expect(lineOptionsBox!.y).toBeGreaterThanOrEqual(8);
    expect(lineOptionsBox!.y + lineOptionsBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 8);
    await lineOptions.hover();
    await expect(lineOptions).toBeVisible();
    await lineOptions.getByRole("menuitemcheckbox", { name: "Price line", exact: true }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.currentPriceLineVisible,
    )).toBe(false);

    const axisSettingsMenu = await openPriceMenu();
    await axisSettingsMenu.getByRole("menuitem", { name: "More settings", exact: true }).click();
    const scaleSettings = page.getByRole("dialog", { name: /Settings|设置/ });
    await expect(scaleSettings).toBeVisible();
    await scaleSettings.getByRole("checkbox", { name: "坐标轴边框" }).uncheck();
    await scaleSettings.locator("button").last().click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.axisBorderVisible,
    )).toBe(false);
  });

  test("price-axis menu moves the scale to the left and persists its position", async ({ page }) => {
    const openPriceMenu = async () => {
      await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
      const point = await axisCanvasPoint(page, "price");
      expect(point).not.toBeNull();
      await page.mouse.click(point!.x, point!.y, { button: "right" });
      const menu = page.getByRole("menu", { name: "Price axis actions" });
      await expect(menu).toBeVisible();
      return menu;
    };
    const menu = await openPriceMenu();
    await menu.getByRole("menuitem", { name: "Move scale to left", exact: true }).click();
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.axisPosition,
    )).toBe("left");
    await expect.poll(() => page.evaluate(() => {
      const root = document.querySelector<HTMLElement>("[data-testid=price-chart-root]");
      const marker = document.querySelector<HTMLElement>("[data-testid=current-price-marker]");
      if (!root || !marker) return false;
      const rootRect = root.getBoundingClientRect();
      const markerRect = marker.getBoundingClientRect();
      const leftScaleCanvas = [...root.querySelectorAll("canvas")].some((canvas) => {
        const rect = canvas.getBoundingClientRect();
        return rect.width >= 70 && rect.width <= 90
          && rect.height > rootRect.height * 0.5
          && Math.abs(rect.left - rootRect.left) < 1;
      });
      return leftScaleCanvas
        && marker.dataset.priceScalePosition === "left"
        && Math.abs(markerRect.left - rootRect.left) < 1
        && markerRect.width >= 70;
    })).toBe(true);

    // An axis is only painted while its scale owns a data source, so the main
    // series has to move with the axis. Without this the left strip stays empty
    // and the price labels disappear.
    await expect.poll(() => page.evaluate(() =>
      window.__chartInteractionTest?.snapshot().mainSeriesPriceScaleId ?? null,
    )).toBe("left");
    await expect.poll(() => page.evaluate(() => {
      const range = window.__chartInteractionTest?.snapshot().priceScaleVisibleRanges.left;
      return Boolean(range && Number.isFinite(range.from) && range.to > range.from);
    })).toBe(true);
    await expect.poll(() => page.evaluate(() =>
      window.__chartInteractionTest?.snapshot().priceScaleWidths.right ?? -1,
    )).toBe(0);

    // The axis also stays interactive on the left: right-clicking it reopens
    // the price-axis menu, now offering the move back to the right.
    const leftAxisPoint = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>("[data-testid=price-chart-root]");
      if (!root) return null;
      const rect = root.getBoundingClientRect();
      return { x: rect.left + 8, y: rect.top + rect.height * 0.45 };
    });
    expect(leftAxisPoint).not.toBeNull();
    await page.mouse.click(leftAxisPoint!.x, leftAxisPoint!.y, { button: "right" });
    const leftMenu = page.getByRole("menu", { name: "Price axis actions" });
    await expect(leftMenu).toBeVisible();
    await expect(leftMenu.getByRole("menuitem", { name: "Move scale to right", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(leftMenu).toBeHidden();
  });

  test("a persisted left axis position is applied on load without any interaction", async ({ page }) => {
    // The settings effect is a layout effect and the chart is created by a
    // passive effect, so the first pass has no chart. Without `ready` in its
    // dependency list the persisted axis side was never applied after a reload.
    await page.addInitScript(() => {
      for (const key of [
        "marketlens.chart-settings-migration.tradingview-defaults-v1",
        "marketlens.chart-settings-migration.grid-crosshair-dotted-v1",
        "marketlens.chart-settings-migration.tradingview-menu-visual-v2",
      ]) {
        localStorage.setItem(key, "complete");
      }
      localStorage.setItem(
        "marketlens.chart-settings.v1",
        JSON.stringify({ scales: { axisPosition: "left", priceLabelsVisible: true, mode: "normal" } }),
      );
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });

    await expect.poll(() => page.evaluate(() =>
      window.__chartInteractionTest?.snapshot().mainSeriesPriceScaleId ?? null,
    )).toBe("left");
    await expect.poll(() => page.evaluate(() =>
      window.__chartInteractionTest?.snapshot().priceScaleWidths.right ?? -1,
    )).toBe(0);
    await expect.poll(() => page.evaluate(() => {
      const range = window.__chartInteractionTest?.snapshot().priceScaleVisibleRanges.left;
      return Boolean(range && Number.isFinite(range.from) && range.to > range.from);
    })).toBe(true);
  });

  test("price-axis menu locks the price-to-bar ratio to the live chart value", async ({ page }) => {
    const ratioOf = () => page.evaluate(() => {
      const snapshot = window.__chartInteractionTest?.snapshot();
      const range = snapshot?.priceScaleVisibleRanges.right;
      const bars = snapshot?.actualLogicalRange;
      if (!range || !bars) return null;
      const barSpan = bars.to - bars.from;
      if (!Number.isFinite(barSpan) || barSpan <= 0) return null;
      return (range.to - range.from) / barSpan;
    });

    const point = await axisCanvasPoint(page, "price");
    expect(point).not.toBeNull();
    await page.mouse.click(point!.x, point!.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Price axis actions" });
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitemcheckbox", { name: "Lock price to bar ratio", exact: true }).click();
    await expect(menu).toBeHidden();

    await expect.poll(() => page.evaluate(() => {
      const scales = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales ?? {};
      return scales.lockPriceToBarRatio === true && Number.isFinite(scales.lockedPriceToBarRatio)
        && scales.lockedPriceToBarRatio > 0;
    })).toBe(true);

    const lockedRatio = await ratioOf();
    expect(lockedRatio).not.toBeNull();

    // Changing the visible bar count must keep the price-per-bar ratio.
    await page.evaluate(() => window.__chartInteractionTest?.setBarSpacing(24));
    await expect.poll(ratioOf).toBeGreaterThan(0);
    const afterZoom = await ratioOf();
    expect(afterZoom).not.toBeNull();
    expect(Math.abs(afterZoom! - lockedRatio!) / lockedRatio!).toBeLessThan(0.02);
  });

  test("time-axis menu resets time, exposes timezone/session/settings, and keeps bottom navigation", async ({ page }) => {
    await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
    await expect(page.getByTestId("chart-time-toolbar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Go to", exact: true })).toBeVisible();
    for (const shortcut of ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y", "All"]) {
      await expect(page.getByRole("button", { name: shortcut, exact: true })).toBeVisible();
    }

    const point = await axisCanvasPoint(page, "time");
    expect(point).not.toBeNull();
    await page.mouse.click(point!.x, point!.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Time axis actions" });
    await expect(menu).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.y).toBeGreaterThanOrEqual(point!.y - menuBox!.height - 8);
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(768 - 6);
    await expect(menu.getByRole("menuitem", { name: "Reset time scale", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Time zone", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Trading session", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Chart settings", exact: true })).toBeVisible();
    const timeZoneTrigger = menu.getByRole("menuitem", { name: "Time zone", exact: true });
    await timeZoneTrigger.hover();
    const timeZoneMenu = page.getByRole("menu", { name: "Time zone options" });
    await expect(timeZoneMenu).toBeVisible();
    const [timeZoneTriggerBox, timeZoneMenuBox] = await Promise.all([timeZoneTrigger.boundingBox(), timeZoneMenu.boundingBox()]);
    expect(timeZoneTriggerBox).not.toBeNull();
    expect(timeZoneMenuBox).not.toBeNull();
    expect(timeZoneMenuBox!.y).toBeGreaterThanOrEqual(8);
    expect(timeZoneMenuBox!.y + timeZoneMenuBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 8);
    await timeZoneMenu.hover();
    await expect(timeZoneMenu).toBeVisible();
    await timeZoneMenu.getByRole("menuitemradio", { name: "UTC", exact: true }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chartTimeZone") ?? "null"))).toBe("UTC");
  });

  test("chart context menu opens with the TradingView action groups and closes with Escape", async ({ page }) => {
    const box = await page.getByTestId("price-chart-root").boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.52, box!.y + box!.height * 0.46, { button: "right" });
    const menu = page.getByRole("menu", { name: "Chart actions" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Create Alert/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Remove .* from Watchlist|Add .* to Watchlist/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Copy Price/ })).toBeVisible();
    const menuItems = await menu.getByRole("menuitem").allTextContents();
    const sellIndex = menuItems.findIndex((item) => item.includes("Sell"));
    const buyIndex = menuItems.findIndex((item) => item.includes("Buy"));
    expect(sellIndex).toBeGreaterThanOrEqual(0);
    expect(sellIndex).toBeLessThan(buyIndex);
    expect(menuItems[sellIndex]).toContain("Alt + Shift + S");
    expect(menuItems[buyIndex]).not.toContain("Alt + Shift + B");
    await expect(menu.getByRole("menuitem", { name: /Draw Horizontal Line/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Reset chart view/i })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /Chart settings/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });

  test("price-axis submenus stay inside the viewport when opened near its bottom edge", async ({ page }) => {
    await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
    await page.setViewportSize({ width: 1366, height: 600 });
    await expect(page.getByTestId("price-chart-root")).toBeVisible();
    const point = await axisCanvasPoint(page, "price", "bottom");
    expect(point).not.toBeNull();
    await page.mouse.click(point!.x, point!.y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Price axis actions" });
    await expect(menu).toBeVisible();

    for (const [triggerName, submenuName, expectedCount] of [
      ["Labels", "Label options", 10],
      ["Lines", "Line options", 5],
    ] as const) {
      await menu.getByRole("menuitem", { name: triggerName, exact: true }).hover();
      const submenu = page.getByRole("menu", { name: submenuName });
      await expect(submenu).toBeVisible();
      await expect.poll(async () => {
        const box = await submenu.boundingBox();
        return box ? box.y + box.height : Number.POSITIVE_INFINITY;
      }).toBeLessThanOrEqual(page.viewportSize()!.height - 8);
      const options = submenu.getByRole("menuitemcheckbox");
      await expect(options).toHaveCount(expectedCount);
      for (const option of await options.all()) {
        await expect(option).toBeVisible();
        const box = await option.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(8);
        expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 8);
      }
    }
  });
});











