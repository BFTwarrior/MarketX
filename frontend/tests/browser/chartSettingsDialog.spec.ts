import { readFileSync } from "node:fs";
import { expect, test, type Locator } from "@playwright/test";

test.use({ locale: "en-US", viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

// Use the application's persisted compatibility keys without importing its browser-only stores.
function storageKey(source: string, constant: string) {
  const key = source.match(new RegExp(String.raw`const\s+${constant}\s*=\s*["']([^"']+)["']`))?.[1];
  if (!key) throw new Error("Missing chart storage key " + constant);
  return key;
}
const store = readFileSync(new URL("../../src/store/chartSettingsStore.ts", import.meta.url), "utf8");
const dialogState = readFileSync(new URL("../../src/components/chart/settings/useChartSettingsDialogState.ts", import.meta.url), "utf8");
const keys = {
  settings: storageKey(store, "STORAGE_KEY"),
  defaults: storageKey(store, "TRADINGVIEW_DEFAULTS_MIGRATION_KEY"),
  grid: storageKey(store, "GRID_CROSSHAIR_MIGRATION_KEY"),
  template: storageKey(dialogState, "TEMPLATE_STORAGE_KEY"),
};

async function selectSettingOption(dialog: Locator, label: string, option: string) {
  const trigger = dialog.getByRole("button", { name: label, exact: true });
  await trigger.click();
  const listbox = dialog.page().getByRole("listbox", { name: label, exact: true });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: option, exact: true }).click();
  await expect(trigger).toContainText(option);
}

test("settings dialog matches the compact TV layout and applies grid and scale choices", async ({ page }) => {
  test.setTimeout(45_000);
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();

  await page.locator('[data-toolbar-control="settings"]').click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBe(750);
  expect(box!.height).toBe(562);
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeCloseTo((viewport.width - box!.width) / 2, 0);
  expect(box!.y).toBeCloseTo((viewport.height - box!.height) / 2, 0);
  await expect(page.locator(".platform-dialog-overlay")).toHaveCSS("backdrop-filter", "none");
  await expect(page.locator(".platform-dialog-overlay")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const tabs = await dialog.getByRole("tab").allTextContents();
  expect(tabs).toHaveLength(7);
  expect(tabs).toEqual([
    "Symbol", "Status line", "Scales and lines", "Canvas", "Trading", "Alerts", "Events",
  ]);
  await expect(dialog.getByRole("tab", { name: /extensions$/i })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Chart style" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Body up color" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Body down color" })).toBeVisible();

  await dialog.getByRole("tab", { name: "Canvas" }).click();
  const canvasBox = await dialog.boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(canvasBox!.height).toBeGreaterThan(box!.height);
  await expect(dialog.getByRole("checkbox", { name: "Vertical grid lines" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Horizontal grid lines" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();

  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("tab", { name: "Scales and lines" }).click();
  await selectSettingOption(dialog, "Scale mode", "Logarithmic");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  await selectSettingOption(dialog, "Time zone", "(UTC-5) New York");
  await dialog.getByRole("button", { name: "Apply" }).click();

  await expect.poll(async () =>
    page.evaluate((keys) => JSON.parse(localStorage.getItem(keys.settings) ?? "{}").scales?.mode, keys),
  ).toBe("log");
  await expect.poll(async () =>
    page.evaluate((keys) => JSON.parse(localStorage.getItem(keys.settings) ?? "{}").appearance?.vertGridVisible, keys),
  ).toBe(false);
  await expect.poll(async () =>
    page.evaluate((keys) => JSON.parse(localStorage.getItem(keys.settings) ?? "{}").appearance?.vertGridStyle, keys),
  ).toBe("dashed");
  await expect.poll(async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("chartTimeZone") ?? "null")),
  ).toBe("America/New_York");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.locator('[data-toolbar-control="settings"]').click();
  const reopened = page.getByRole("dialog", { name: /设置|Settings/ });
  await reopened.getByRole("tab", { name: "Canvas" }).click();
  await expect(reopened.getByRole("checkbox", { name: "Vertical grid lines" })).not.toBeChecked();
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toContainText("Dashed");
  await expect(reopened.getByRole("tab", { name: /extensions$/i })).toHaveCount(0);
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toBeVisible();
  await reopened.getByRole("button", { name: "Cancel" }).click();

  const styleButton = page.getByRole("button", { name: "Candles" });
  await expect(styleButton).toBeVisible();
  await styleButton.click();
  const styleMenu = page.getByRole("menu", { name: "Chart style" });
  await expect(styleMenu.getByRole("menuitemradio", { name: "Candles" })).toHaveAttribute("aria-checked", "true");
  await styleButton.click();
  await expect(styleMenu).toHaveCount(0);
});

test("cancelled chart settings edits stay in the draft", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript((keys) => {
    localStorage.setItem(keys.settings, JSON.stringify({
      appearance: { vertGridVisible: true, vertGridStyle: "dotted", horzGridStyle: "dotted" },
      scales: { mode: "normal", timeZone: "exchange" },
    }));
    localStorage.setItem(keys.defaults, "complete");
    localStorage.setItem(keys.grid, "complete");
    localStorage.setItem("chartTimeZone", JSON.stringify("exchange"));
  }, keys);
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.locator('[data-toolbar-control="settings"]').click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await dialog.getByRole("tab", { name: "Canvas" }).click();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();
  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  await selectSettingOption(dialog, "Time zone", "(UTC-5) New York");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle, settings.scales?.mode, settings.scales?.timeZone];
  }, keys)).toEqual([true, "dotted", "normal", "exchange"]);
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem("chartTimeZone") ?? "null"))).toBe("exchange");

  await page.locator('[data-toolbar-control="settings"]').click();
  const reopened = page.getByRole("dialog", { name: /设置|Settings/ });
  await reopened.getByRole("tab", { name: "Canvas" }).click();
  await expect(reopened.getByRole("checkbox", { name: "Vertical grid lines" })).toBeChecked();
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toContainText("Dotted");
  await reopened.getByRole("button", { name: "Cancel" }).click();
});

test("saved templates update the draft and persist only after Apply", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript((keys) => {
    localStorage.setItem(keys.settings, JSON.stringify({
      appearance: { vertGridVisible: true, vertGridStyle: "dotted", horzGridStyle: "dotted" },
      scales: { mode: "normal", timeZone: "exchange" },
    }));
    localStorage.setItem(keys.defaults, "complete");
    localStorage.setItem(keys.grid, "complete");
    localStorage.removeItem(keys.template);
  }, keys);
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.locator('[data-toolbar-control="settings"]').click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await dialog.getByRole("tab", { name: "Canvas" }).click();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();
  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("button", { name: "Template" }).click();
  await dialog.getByRole("button", { name: "Save current settings as template" }).click();

  await expect.poll(async () => page.evaluate((keys) => {
    const template = JSON.parse(localStorage.getItem(keys.template) ?? "{}");
    return [template.appearance?.vertGridVisible, template.appearance?.vertGridStyle];
  }, keys)).toEqual([false, "dashed"]);
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  }, keys)).toEqual([true, "dotted"]);

  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).check();
  await selectSettingOption(dialog, "Vertical grid style", "Solid");
  await dialog.getByRole("button", { name: "Template" }).click();
  await dialog.getByRole("button", { name: "Apply saved template" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Vertical grid lines" })).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Vertical grid style" })).toContainText("Dashed");
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  }, keys)).toEqual([true, "dotted"]);

  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  }, keys)).toEqual([false, "dashed"]);
});

test("chart settings reset once to TV defaults and saved template data remains intact", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript((keys) => {
    localStorage.setItem(keys.settings, JSON.stringify({
      appearance: {
        vertGridVisible: false,
        vertGridColor: "#123456",
        vertGridOpacity: 0.4,
        vertGridStyle: "dashed",
        horzGridStyle: "solid",
        crosshairColor: "#abcdef",
        crosshairWidth: 3,
        crosshairStyle: "solid",
      },
      scales: { mode: "log" },
    }));
    localStorage.setItem(keys.template, JSON.stringify({
      appearance: { vertGridStyle: "solid", horzGridStyle: "dashed", crosshairStyle: "solid", crosshairColor: "#fedcba" },
      scales: { mode: "percent" },
    }));
  }, keys);
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.locator('[data-toolbar-control="settings"]').click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridStyle, settings.appearance?.horzGridStyle, settings.appearance?.crosshairStyle];
  }, keys)).toEqual(["dotted", "dotted", "dashed"]);
  await expect.poll(async () => page.evaluate((keys) => {
    const template = JSON.parse(localStorage.getItem(keys.template) ?? "{}");
    return [template.appearance?.vertGridStyle, template.appearance?.horzGridStyle, template.appearance?.crosshairStyle];
  }, keys)).toEqual(["dotted", "dotted", "dashed"]);
  await expect.poll(async () => page.evaluate((keys) => {
    const template = JSON.parse(localStorage.getItem(keys.template) ?? "{}");
    return [template.appearance?.crosshairColor, template.scales?.mode];
  }, keys)).toEqual(["#fedcba", "percent"]);
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridColor, settings.appearance?.vertGridOpacity, settings.appearance?.crosshairColor, settings.appearance?.crosshairWidth, settings.scales?.mode];
  }, keys)).toEqual([true, "#202938", 1, "#7f8aa3", 1, "normal"]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

test("removing the extensions tab preserves values owned by standard settings", async ({ page }) => {
  test.setTimeout(45_000);
  const saved = {
    status: { lastDayChangeVisible: false, backgroundVisible: false, backgroundOpacity: 0.37 },
    scales: { mode: "log", symbolCodeMode: "valueLine" },
    symbol: { contractAdjustment: true, dividendAdjustment: true },
  };
  await page.addInitScript(({ settings, keys }) => {
    localStorage.setItem(keys.settings, JSON.stringify(settings));
    localStorage.setItem(keys.defaults, "complete");
    localStorage.setItem(keys.grid, "complete");
  }, { settings: saved, keys });
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.locator('[data-toolbar-control="settings"]').click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect(dialog.getByRole("tab")).toHaveCount(7);
  await expect(dialog.getByRole("tab", { name: /extensions$/i })).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Status line" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Last day change value" })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Background" })).not.toBeChecked();
  await expect(dialog.getByLabel("Background opacity")).toHaveValue("37");
  await dialog.getByRole("tab", { name: "Scales and lines" }).click();
  await expect(dialog.getByRole("button", { name: "Scale mode", exact: true })).toContainText("Logarithmic");
  await expect(dialog.getByRole("button", { name: "Symbol", exact: true })).toContainText("Line");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  // Stored stock and futures preferences survive a crypto settings edit.
  await expect(dialog.getByRole("checkbox", { name: "Adjust for contract changes" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: "Adjust data for dividends" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect.poll(async () => page.evaluate((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings) ?? "{}");
    return {
      status: [settings.status?.lastDayChangeVisible, settings.status?.backgroundVisible, settings.status?.backgroundOpacity],
      scales: [settings.scales?.mode, settings.scales?.symbolCodeMode],
      symbol: [settings.symbol?.contractAdjustment, settings.symbol?.dividendAdjustment],
    };
  }, keys)).toEqual({
    status: [false, false, 0.37],
    scales: ["log", "valueLine"],
    symbol: [true, true],
  });
});

test("drawing toolbar omits global color control and decorative help badges", async ({ page }) => {
  await page.goto("/?marketxPreview=binance-ethusdt", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  const rail = page.locator("[data-drawing-toolbar]").first();
  await expect(rail.locator('[data-rail-utility="color"]')).toHaveCount(0);
  await expect(rail.locator(".drawing-tool-help-badge")).toHaveCount(0);
  const lineGroup = rail.locator('[data-drawing-group="lines"]');
  await lineGroup.locator("[data-rail-arrow]").click();
  await expect(page.locator(".drawing-tool-help-badge")).toHaveCount(0);
  await expect(page.locator('[data-drawing-tool-id="ray"]')).toBeVisible();
});
